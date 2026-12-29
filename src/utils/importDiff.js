export function buildImportDiff(incomingRecords = [], existingRecords = []) {
  const existingById = new Map(existingRecords.map((item) => [item.id, item]));
  const existingTitles = new Map(
    existingRecords.map((item) => [String(item.title || '').trim().toLowerCase(), item])
  );
  const add = [];
  const update = [];
  const skip = [];
  const conflicts = [];

  incomingRecords.forEach((incoming) => {
    const existingByIdRecord = existingById.get(incoming.id);
    const existingByTitle = existingTitles.get(String(incoming.title || '').trim().toLowerCase());
    const existing = existingByIdRecord || existingByTitle;
    if (!existing) {
      add.push(incoming);
      return;
    }
    if (existingByIdRecord && Number(incoming.updatedAtTs || 0) > Number(existing.updatedAtTs || 0)) {
      update.push({ incoming, existing });
      return;
    }
    if (existingByTitle && existingByTitle.id !== incoming.id) {
      conflicts.push({ incoming, existing });
      return;
    }
    skip.push(incoming);
  });

  return {
    addCount: add.length,
    updateCount: update.length,
    skipCount: skip.length,
    conflictCount: conflicts.length,
    add,
    update,
    skip,
    conflicts,
  };
}
