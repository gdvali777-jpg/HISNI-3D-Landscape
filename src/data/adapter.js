/*
 * Inventory data layer.
 *
 * Static apartment geometry and the snapshot status/price live in /data/apartments.json.
 * Live status/price come READ-ONLY from the Bitrix24 product catalog (crm.biograpi.ge):
 * scripts/refresh-inventory.mjs runs in GitHub Actions (on a manual workflow run or a push to main,
 * no schedule) with the repository secret BITRIX_WEBHOOK_URL and writes /data/inventory.json:
 *   [{ "id": "<site apartment id>", "status": "available" | "reserved" | "queue" | "sold" | "nfs", "price_usd": 123000 }]
 * Prices only for available/queue units; no contact, deal or client data.
 * If that file is missing (secret not set), the site keeps the snapshot.
 * Do NOT call Bitrix from the browser and never ship a webhook/token to the client.
 * Block IV has not been uploaded.
 */
export const INVENTORY = {
  mode: 'api',                       // live status/price from data/inventory.json (Bitrix24 sync on manual run / push to main)
  url: `${import.meta.env.BASE_URL}data/inventory.json`,
  refreshMs: 60000,
};

// Public sales line. The number is the one published as a tel: link on biograpi.ge.
// On desktop (mouse + hover) the call buttons open a WhatsApp chat instead of a tel: link.
export const CONTACT = {
  phone: '0322 500 505',
  tel: 'tel:+995322500505',
  whatsappPhone: '577 35 35 81',
  whatsapp: 'https://api.whatsapp.com/send?phone=995577353581',
};

// Lead delivery. Empty on purpose: the form never posts anywhere until a URL is set.
// Do not put a webhook, token, or Bitrix endpoint here.
export const LEAD = {
  url: '',
};

// Placeholder mapping from Bitrix24 fields → demo schema. Field names MUST be confirmed
// against the real Bitrix setup (smart-process / catalog / deal fields).
const BITRIX_STATUS = { AVAILABLE: 'available', FREE: 'available', 'თავისუფალი': 'available', RESERVED: 'reserved', 'დაჯავშნილი': 'reserved', SOLD: 'sold', 'გაყიდული': 'sold', NFS: 'nfs', QUEUE: 'queue' };
export function mapBitrixItem(item) {
  return {
    id: item.UF_APARTMENT_CODE ?? item.id,                       // e.g. "B3-12-05" (to confirm)
    status: BITRIX_STATUS[String(item.UF_STATUS ?? item.status ?? '').toUpperCase()] ?? 'unknown',
    price_usd: item.UF_PRICE_USD != null ? Number(item.UF_PRICE_USD) : (item.price_usd ?? null),
  };
}

export async function loadApartments(base = import.meta.env.BASE_URL) {
  // no-cache: revalidate with the server each load (a cheap 304 when unchanged), so Bitrix refreshes show at once.
  const res = await fetch(`${base}data/apartments.json`, { cache: "no-cache" });
  const doc = await res.json();
  const types = new Map(doc.types.map((t) => [t.key, t]));
  doc.apartments.forEach((a) => { a.type = types.get(a.type_key); a.area = a.area_m2 ?? a.type.area_m2; a.facing = 'orientation' in a ? a.orientation : a.type.orientation; a.slotR = a.slot ?? a.type.slot; });
  const override = new URLSearchParams(location.search).get('inventory');
  if (INVENTORY.mode === 'api' || override) {
    try { await applyLive(doc, override || INVENTORY.url); } catch (e) { console.warn('[hisni] live inventory unavailable, using sample data', e); }
  }
  return doc;
}

export async function applyLive(doc, url) {
  const res = await fetch(url, { headers: { Accept: 'application/json' }, credentials: 'omit', cache: 'no-cache' });
  if (!res.ok) throw new Error(`inventory ${res.status}`);
  const rows = (await res.json()).map(mapBitrixItem);
  const byId = new Map(doc.apartments.map((a) => [a.id, a]));
  for (const r of rows) {
    const a = byId.get(r.id); if (!a) continue;
    a.status = r.status; a.sample = false; a.source = 'live';
    if (r.status === 'available' || r.status === 'queue') a.price_usd = r.price_usd;
    else { delete a.price_usd; delete a.price_per_m2_usd; }
  }
  doc.meta.live = true;
}

// Lead stub. Never sends a deal id, and does not call any endpoint while LEAD.url is empty.
// Sold, reserved, not-for-sale and queue prices are not shown and are omitted from the client file.
export async function submitLead(payload) {
  const body = {
    apartment_id: payload.apartment_id || '',
    name: payload.name || '',
    phone: payload.phone || '',
  };
  if (!LEAD.url) {
    console.info('[hisni] lead form not sent (LEAD.url empty)', { apartment_id: body.apartment_id });
    return { ok: false, stub: true, reason: 'unconfigured' };
  }
  try {
    const res = await fetch(LEAD.url, {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      credentials: 'omit',
    });
    if (!res.ok) return { ok: false, stub: false, reason: 'http' };
    return { ok: true, stub: false };
  } catch {
    return { ok: false, stub: false, reason: 'network' };
  }
}
