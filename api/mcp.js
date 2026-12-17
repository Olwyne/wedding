import crypto from 'crypto';
import { admin } from './lib/auth.js';

// Remote MCP server (Streamable HTTP, stateless JSON-RPC): read + create/update, no delete.
// Auth: `Authorization: Bearer <personal key>`, generated per user in back office Settings (only its SHA-256 is stored,
// on admins/<uid>.mcpKeyHash, and only honoured while admins/<uid>.mcpEnabled is true). Every call acts as that user:
// it is bounded by the user's own permissions and writes are recorded in `auditLog`. `admins` is deliberately not exposed.
const COLLECTIONS = ['guests', 'guestNotes', 'events', 'tables', 'vendors', 'tasks', 'runOfShow', 'timelineLanes', 'blocks'];
const SINGLE_DOCS = { general: 'settings/general', budget: 'settings/budget' };

const FIELDS_DOC = 'Sous-champs via dot-notation (ex. "rsvp.confirmedEvents.<eventId>": true). '
  + 'guests: name, rsvp{status,adults,children,confirmedEvents{eventId:bool}}, maxAdults, maxChildren. '
  + 'guestNotes (privé, l\'id du document = l\'id de l\'invité): name, relation (lien avec les mariés), placementNotes (contraintes de placement). '
  + 'vendors (= prestataires et dépenses du budget): category, name, contact, status, total (nombre en €), dueDate, link, notes, payments[]. '
  + 'tasks (checklist): title, description, status (todo|in_progress|done), dueDate, assignedTo, milestone.';

const TOOLS = [
  {
    name: 'list_collection',
    description: `Liste les documents d'une collection du back office. Collections: ${COLLECTIONS.join(', ')}. Pour guests, "status" filtre sur rsvp.status (confirmed | declined | pending).`,
    inputSchema: {
      type: 'object',
      properties: {
        collection: { type: 'string', enum: COLLECTIONS },
        status: { type: 'string', enum: ['confirmed', 'declined', 'pending'] },
      },
      required: ['collection'],
    },
  },
  {
    name: 'get_settings',
    description: 'Lit les réglages du site (general) ou le budget (budget).',
    inputSchema: {
      type: 'object',
      properties: { name: { type: 'string', enum: Object.keys(SINGLE_DOCS) } },
      required: ['name'],
    },
  },
  {
    name: 'create_document',
    description: `Crée un document dans une collection. ${FIELDS_DOC}`,
    inputSchema: {
      type: 'object',
      properties: { collection: { type: 'string', enum: COLLECTIONS }, fields: { type: 'object' } },
      required: ['collection', 'fields'],
    },
  },
  {
    name: 'update_document',
    description: `Modifie des champs d'un document existant, les autres champs sont conservés. Ex.: cocher une tâche = {status:"done"}. ${FIELDS_DOC}`,
    inputSchema: {
      type: 'object',
      properties: {
        collection: { type: 'string', enum: COLLECTIONS },
        id: { type: 'string' },
        fields: { type: 'object' },
      },
      required: ['collection', 'id', 'fields'],
    },
  },
  {
    name: 'update_settings',
    description: "Modifie le budget (budget: target = budget total en €, categoryTargets = {catégorie: €}) ou les réglages (general). Fusionne avec l'existant.",
    inputSchema: {
      type: 'object',
      properties: { name: { type: 'string', enum: Object.keys(SINGLE_DOCS) }, fields: { type: 'object' } },
      required: ['name', 'fields'],
    },
  },
  {
    name: 'rsvp_summary',
    description: 'Totaux RSVP: invités par statut, adultes/enfants confirmés.',
    inputSchema: { type: 'object', properties: {} },
  },
];

const db = () => admin.firestore();

// Which back-office permission section governs each MCP collection / settings doc.
const SECTION_OF = {
  guests: 'guests', guestNotes: 'guests', events: 'events', tables: 'tables', vendors: 'vendors', tasks: 'todo',
  runOfShow: 'dayof', timelineLanes: 'dayof', blocks: 'blocks', general: 'settings', budget: 'budget',
};

function need(user, target, level) {
  const have = user.permissions?.[SECTION_OF[target]] || 'none';
  const ok = level === 'read' ? have === 'read' || have === 'write' : have === 'write';
  if (!ok) throw new Error('Permission refusée pour cet utilisateur');
}

async function logAudit(user, action, collection, docId, fields) {
  try {
    const who = [user.firstName, user.lastName].filter(Boolean).join(' ') || user.email;
    const changes = {};
    for (const [k, v] of Object.entries(fields || {})) changes[k] = v == null ? '∅' : typeof v === 'object' ? '[…]' : String(v).slice(0, 80);
    await db().collection('auditLog').add({
      at: new Date().toISOString(), uid: user.uid, email: user.email || '', who: `${who} (MCP)`, via: 'mcp',
      action, collection, docId, label: String(fields?.name || fields?.title || docId).slice(0, 80), changes,
    });
  } catch (e) {
    console.warn('audit log failed', e.message);
  }
}

// Firestore Timestamps → ISO strings so JSON stays readable.
const plain = (v) => JSON.parse(JSON.stringify(v, (_, x) => (x?.toDate ? x.toDate().toISOString() : x)));

async function callTool(name, args = {}, user) {
  if (name === 'list_collection') {
    if (!COLLECTIONS.includes(args.collection)) throw new Error('Unknown collection');
    need(user, args.collection, 'read');
    const snap = await db().collection(args.collection).get();
    let docs = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    if (args.collection === 'guests' && args.status) {
      docs = docs.filter((g) => (g.rsvp?.status || 'pending') === args.status);
    }
    return plain(docs);
  }
  if (name === 'get_settings') {
    const path = SINGLE_DOCS[args.name];
    if (!path) throw new Error('Unknown settings doc');
    need(user, args.name, 'read');
    const doc = await db().doc(path).get();
    return plain(doc.data() ?? null);
  }
  if (name === 'create_document' || name === 'update_document' || name === 'update_settings') {
    const { fields } = args;
    if (!fields || typeof fields !== 'object' || Array.isArray(fields) || !Object.keys(fields).length) {
      throw new Error('fields must be a non-empty object');
    }
    if (name === 'create_document') {
      if (!COLLECTIONS.includes(args.collection)) throw new Error('Unknown collection');
      need(user, args.collection, 'write');
      const ref = await db().collection(args.collection).add({ ...fields, createdAt: new Date().toISOString() });
      await logAudit(user, 'create', args.collection, ref.id, fields);
      return { id: ref.id };
    }
    if (name === 'update_document') {
      if (!COLLECTIONS.includes(args.collection) || !args.id) throw new Error('Unknown collection or missing id');
      need(user, args.collection, 'write');
      const ref = db().collection(args.collection).doc(args.id);
      // guestNotes docs are keyed by guest id and may not exist yet: upsert them; everything else throws if the doc is missing.
      if (args.collection === 'guestNotes') await ref.set(fields, { merge: true });
      else await ref.update(fields);
      await logAudit(user, 'update', args.collection, args.id, fields);
      return { ok: true };
    }
    const path = SINGLE_DOCS[args.name];
    if (!path) throw new Error('Unknown settings doc');
    need(user, args.name, 'write');
    await db().doc(path).set(fields, { merge: true });
    await logAudit(user, 'update', 'settings', args.name, fields);
    return { ok: true };
  }
  if (name === 'rsvp_summary') {
    need(user, 'guests', 'read');
    const snap = await db().collection('guests').get();
    const out = { guests: snap.size, confirmed: 0, declined: 0, pending: 0, adults: 0, children: 0 };
    for (const d of snap.docs) {
      const r = d.data().rsvp || {};
      const status = r.status === 'confirmed' || r.status === 'declined' ? r.status : 'pending';
      out[status]++;
      if (status === 'confirmed') {
        out.adults += r.adults ?? 0;
        out.children += r.children ?? 0;
      }
    }
    return out;
  }
  throw new Error('Unknown tool');
}

// Resolves the Bearer key to the back-office user it was generated for (null if unknown or MCP disabled).
async function authenticate(req) {
  const given = (req.headers.authorization || '').replace(/^Bearer /, '');
  if (!given) return null;
  const hash = crypto.createHash('sha256').update(given).digest('hex');
  const snap = await db().collection('admins').where('mcpKeyHash', '==', hash).limit(1).get();
  if (snap.empty) return null;
  const doc = snap.docs[0];
  const data = doc.data();
  return data.mcpEnabled === true ? { uid: doc.id, ...data } : null;
}

async function handleRpc(msg, user) {
  const { id, method, params } = msg;
  if (id === undefined) return null; // notification (e.g. notifications/initialized)
  const ok = (result) => ({ jsonrpc: '2.0', id, result });
  const err = (code, message) => ({ jsonrpc: '2.0', id, error: { code, message } });

  if (method === 'initialize') {
    return ok({
      protocolVersion: params?.protocolVersion || '2025-03-26',
      capabilities: { tools: {} },
      serverInfo: { name: 'wedding-backoffice', version: '1.0.0' },
    });
  }
  if (method === 'ping') return ok({});
  if (method === 'tools/list') return ok({ tools: TOOLS });
  if (method === 'tools/call') {
    try {
      const data = await callTool(params?.name, params?.arguments, user);
      return ok({ content: [{ type: 'text', text: JSON.stringify(data) }] });
    } catch (e) {
      return ok({ isError: true, content: [{ type: 'text', text: e.message }] });
    }
  }
  return err(-32601, 'Method not found');
}

export default async function handler(req, res) {
  const user = await authenticate(req).catch((e) => { console.error('mcp auth failed', e.message); return null; });
  if (!user) return res.status(401).json({ error: 'Unauthorized' });
  if (req.method !== 'POST') return res.status(405).setHeader('Allow', 'POST').end();

  const body = req.body;
  const batch = Array.isArray(body);
  const replies = (await Promise.all((batch ? body : [body]).map((m) => handleRpc(m, user)))).filter(Boolean);
  if (!replies.length) return res.status(202).end();
  return res.status(200).json(batch ? replies : replies[0]);
}
