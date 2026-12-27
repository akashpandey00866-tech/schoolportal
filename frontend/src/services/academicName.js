// Only names or populated reference objects are displayable; database IDs are
// not class, section or session labels.
export function academicName(...candidates) {
  for (const candidate of candidates) {
    const value = candidate && typeof candidate === 'object' ? candidate.name || candidate.label : candidate;
    if (typeof value !== 'string') continue;
    const name = value.trim();
    if (!name || /^[a-f\d]{24}$/i.test(name) || /^(class|section|sec|session)[_-]/i.test(name)) continue;
    return name;
  }
  return null;
}
