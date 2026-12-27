// Writes data/bike_workshop_sample.csv: invented repair tickets from a bike workshop that does not exist.
// Usage: node scripts/make-sample.mjs
// The seed is fixed, so the file is the same on every run. The script prints the problems it plants:
// compare them with what `node scripts/probe.mjs` finds.
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import Papa from "papaparse";

const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), "../data/bike_workshop_sample.csv");
const TICKETS = 600;
const DAY = 24 * 60 * 60 * 1000;

const FIRST = ["Alma", "Bruno", "Carla", "Dario", "Elsa", "Farid", "Greta", "Hassan", "Irene", "Jonas", "Kira", "Leo", "Marta", "Nils", "Olga", "Pablo", "Quinn", "Rosa", "Sami", "Tessa"];
const LAST = ["Arden", "Bloom", "Castell", "Dorn", "Ekholm", "Faro", "Grange", "Holt", "Ibarra", "Jansen", "Kessler", "Lund", "Moreau", "Nyberg", "Okoro", "Prado", "Quist", "Reyes", "Stone", "Vidal"];
const RATE_BY_BRANCH = { Riverside: 44, "Old Town": 48, Station: 46 };
const HOURS_BY_SERVICE = { "Puncture repair": [0.5, 1], "Brake adjustment": [0.75, 1.5], "Gear tuning": [1, 2], "Wheel truing": [1, 2.25], "Full service": [2, 3] };
const NOTES = ["", "", "Noise when pedalling uphill", "Prefers a call in the morning", "Asked for a quote first, then said yes", "Front tube replaced", "Second visit this year", "Bike left without a lock, stored inside", "Wants the old parts back"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

// mulberry32: a small random generator with a seed
let seed = 20261227;
function random() {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const between = (min, max) => min + Math.floor(random() * (max - min + 1));
const pick = (list) => list[between(0, list.length - 1)];

const isoDate = (time) => new Date(time).toISOString().slice(0, 10);
function writeDate(time, style) {
  const [y, m, d] = isoDate(time).split("-");
  if (style === "us") return `${m}/${d}/${y}`;
  if (style === "eu") return `${d}-${m}-${y}`;
  if (style === "month name") return `${MONTHS[m - 1]} ${d}, ${y}`;
  if (style === "epoch") return String((time + DAY / 2) / 1000); // noon, UTC
  return `${y}-${m}-${d}`;
}
const STYLES = ["iso", "iso", "iso", "iso", "iso", "iso", "us", "us", "eu", "month name", "epoch"];

// 1. Clean tickets
const tickets = Array.from({ length: TICKETS }, (_, i) => {
  const first = pick(FIRST), last = pick(LAST);
  const branch = pick(Object.keys(RATE_BY_BRANCH));
  const service = pick(Object.keys(HOURS_BY_SERVICE));
  const [minHours, maxHours] = HOURS_BY_SERVICE[service];
  const hours = between(minHours * 4, maxHours * 4) / 4;
  const discount = random() < 0.35 ? pick([10, 15, 20]) : 0;
  const received = Date.UTC(2025, 0, 2) + between(0, 340) * DAY;
  const status = random() < 0.88 ? "Returned" : pick(["In repair", "Waiting for parts"]);
  const returned = status === "Returned" ? received + between(1, 9) * DAY : null;
  return {
    received, returned, hours, discount, // kept apart from the columns until the file is written
    row: {
      ticket_id: `T-${1001 + i}`,
      received_date: writeDate(received, pick(STYLES)),
      returned_date: returned ? isoDate(returned) : "",
      customer_name: `${first} ${last}`,
      customer_email: `${first}.${last}@example.${pick(["com", "org", "net"])}`.toLowerCase(),
      branch,
      service,
      labor_hours: String(hours),
      hourly_rate: String(RATE_BY_BRANCH[branch]),
      discount_pct: `${discount}%`,
      total_charged: (hours * RATE_BY_BRANCH[branch] * (1 - discount / 100)).toFixed(2),
      payment_method: pick(["Card", "Cash", "Transfer"]),
      status,
      rating: returned && random() < 0.8 ? String(pick([2, 3, 3, 4, 4, 4, 5, 5, 5])) : "",
      notes: pick(NOTES),
    },
  };
});

// 2. Planted problems. Each ticket gets one at most, so the counts below are exact.
const free = tickets.map((_, i) => i);
for (let i = free.length - 1; i > 0; i--) {
  const j = between(0, i);
  [free[i], free[j]] = [free[j], free[i]];
}
function plant(count, fits, change) {
  for (let n = 0; n < count; n++) {
    const at = free.findIndex((i) => fits(tickets[i]));
    change(tickets[free.splice(at, 1)[0]]);
  }
}
const any = () => true;
const isReturned = (t) => t.returned !== null;
const mixCase = (column) => (t) => {
  const text = t.row[column];
  t.row[column] = random() < 0.5 ? text.toLowerCase() : text.toUpperCase();
};

plant(17, isReturned, (t) => { t.row.returned_date = isoDate(t.received - between(2, 20) * DAY); });
plant(31, (t) => t.discount > 0, (t) => { t.row.total_charged = (t.hours * t.row.hourly_rate).toFixed(2); });
plant(6, any, (t) => { t.row.labor_hours = String(t.hours * 60); });
plant(37, any, (t) => { t.row.customer_email = ""; });
plant(24, isReturned, (t) => { t.row.rating = "n/a"; });
plant(48, any, mixCase("branch"));
plant(63, any, mixCase("payment_method"));
plant(4, any, (t) => { t.row.ticket_id = tickets[free.pop()].row.ticket_id; });

const rows = tickets.map((t) => t.row);
for (let n = 0; n < 12; n++) {
  const copy = { ...tickets[free.pop()].row };
  rows.splice(between(0, rows.length), 0, copy);
}

fs.writeFileSync(OUT, Papa.unparse(rows, { newline: "\n" }) + "\n");

const blank = (column) => rows.filter((r) => r[column] === "").length;
console.log(`Wrote ${path.basename(OUT)}: ${rows.length} rows, ${Object.keys(rows[0]).length} columns. Planted:
  Missing: ${blank("returned_date")} returned_date, ${blank("customer_email")} customer_email, ${blank("rating")} rating (plus 24 written "n/a"), ${blank("notes")} notes
  Dates: received_date is written in 5 styles
  Impossible: 17 bikes returned before they were received
  Totals: 37 that do not add up (31 charged without the discount, 6 with minutes typed as hours)
  Duplicates: 12 exact copies, and 4 more tickets that reuse another ticket's id
  Unusual: 6 labor_hours typed in minutes
  Casing: branch and payment_method written in lower, upper and normal case`);
