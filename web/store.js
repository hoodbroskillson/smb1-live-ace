// Keeps the ROM and the moment after the glitch in this browser, for the next visit. Nothing leaves the computer.
const db = () => new Promise((ok, bad) => {
  const r = indexedDB.open("smb1-live-ace", 1);
  r.onupgradeneeded = () => r.result.createObjectStore("kept");
  r.onsuccess = () => ok(r.result); r.onerror = () => bad(r.error);
});
async function run(mode, work) {
  const d = await db();
  try {
    return await new Promise((ok, bad) => {
      const t = d.transaction("kept", mode), r = work(t.objectStore("kept"));
      t.oncomplete = () => ok(r.result); t.onerror = t.onabort = () => bad(t.error);
    });
  } finally { d.close(); }
}
// Some private windows have no storage. The page then simply forgets.
export const recall = (key) => run("readonly", (s) => s.get(key)).catch(() => undefined);
export const remember = (key, value) => run("readwrite", (s) => s.put(value, key)).then(() => true, () => false);
export const forget = () => run("readwrite", (s) => s.clear());
