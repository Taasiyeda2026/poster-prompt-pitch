// A shared template supplies the editor configuration. Each program keeps its
// own identity for routing, access checks, storage, and recovery.
export async function loadProgramProfile(program, entry, readJson) {
  const template = await readJson('programs/' + entry.profile);
  if (!entry.identity) {
    if (program === 'biomimicry-elementary' && template.projectWorkspace?.enabled) {
      const sources = template.projectWorkspace.existingModuleContent ?? {};
      const linked = ['prompt', 'pitch'].filter(id => typeof sources[id] === 'string' && sources[id].length);
      const modules = ['research', 'product', 'prompt', 'poster', 'pitch']
        .filter(id => template.projectWorkspace.modules.includes(id) || linked.includes(id));
      return {
        ...template,
        modules: { ...template.modules, ...Object.fromEntries(modules.map(id => [id, true])) },
        moduleContent: { ...template.moduleContent, ...sources },
        studentWorkspace: { ...template.studentWorkspace, modules },
      };
    }
    return template;
  }
  const identity = await readJson('programs/' + entry.identity);
  if (template.schemaVersion !== 1 || identity.program !== program) {
    throw new Error('Unsupported program identity');
  }
  return {
    ...template,
    program,
    posterTemplate: template.program,
    activityMappingExample: identity.activityMappingExample,
    brand: { ...template.brand, ...identity.brand },
    translations: { ...template.translations, ...identity.translations },
    uiBackground: identity.uiBackground ?? template.uiBackground,
    // A program may own its poster background gallery instead of inheriting the template's.
    backgrounds: identity.backgrounds ?? template.backgrounds,
  };
}
