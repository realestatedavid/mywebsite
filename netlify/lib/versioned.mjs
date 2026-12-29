// Some storage adapters expose the revision only in the listing.
export async function readVersioned(store, key) {
  const doc = await store.getWithMetadata(key, { type: "json" });
  if (!doc || doc.etag) return doc;
  const { blobs } = await store.list();
  const revision = blobs.find((b) => b.key === key)?.etag;
  if (!revision) throw Error("Revision unavailable");
  const data = await store.get(key, { type: "json" });
  return { data, etag: revision };
}
