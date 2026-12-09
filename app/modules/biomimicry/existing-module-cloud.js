import { createBiomimicryModuleApi } from '../../core/cloud/biomimicry-project.js';
import { projectModuleInputs } from './project-inputs.js';

/** Adapt saved input and revisions to the existing prompt/pitch draft contract. */
export function bindExistingProjectModule(binding, moduleId, language) {
  const api = createBiomimicryModuleApi(binding, moduleId);
  let revision;
  return {
    groupTitle: binding.poster.title,
    readOnly: binding.readOnly,
    async readModule() {
      const current = await api.read();
      revision = current.revision;
      return current.status === 'not_started' && !revision ? null : current.state;
    },
    async readPosterValues() {
      return projectModuleInputs(binding.poster.state, language);
    },
    async writeModule(state) {
      if (revision == null) throw new Error('invalid');
      const saved = await api.write({ revision, state, status: 'in_progress' });
      revision = saved.revision;
      return saved;
    },
  };
}
