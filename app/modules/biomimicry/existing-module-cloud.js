import { createBiomimicryModuleApi } from '../../core/cloud/biomimicry-project.js';
import { contentKey, sameContent } from '../../core/cloud/request-savings.js';
import { projectModuleInputs } from './project-inputs.js';

/** Adapt saved input and revisions to the existing prompt/pitch draft contract. */
export function bindExistingProjectModule(binding, moduleId, language) {
  const api = createBiomimicryModuleApi(binding, moduleId);
  let revision;
  let acknowledged = null;
  const storedKey = entry => !api.readOnly && entry?.status === 'in_progress' &&
    Number.isSafeInteger(entry.revision) ? contentKey(entry.state) : null;
  return {
    groupTitle: binding.poster.title,
    readOnly: binding.readOnly,
    async readModule() {
      const current = await api.read();
      revision = current.revision;
      acknowledged = storedKey(current);
      return current.status === 'not_started' && !revision ? null : current.state;
    },
    async readPosterValues() {
      return projectModuleInputs(binding.poster.state, language);
    },
    async writeModule(state) {
      if (revision == null) throw new Error('invalid');
      const sent = contentKey(state);
      if (sameContent(acknowledged, sent)) return { revision, status: 'in_progress', state };
      acknowledged = null;
      const saved = await api.write({ revision, state, status: 'in_progress' });
      revision = saved.revision;
      if (sameContent(storedKey(saved), sent)) acknowledged = sent;
      return saved;
    },
  };
}
