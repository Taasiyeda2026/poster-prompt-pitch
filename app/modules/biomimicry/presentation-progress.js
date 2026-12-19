import { createBiomimicryModuleApi } from '../../core/cloud/biomimicry-project.js';
import { createProjectAutosave } from '../../core/cloud/biomimicry-autosave.js';

// Presentation is an activity inside pitch. Retain its answers and completion
// flag, and use the same revision check as the speech editor.
export async function trackPresentation(frame, binding, language) {
  const api = createBiomimicryModuleApi(binding, 'pitch');
  const initial = await api.read();
  const state = initial.state;
  const message = document.createElement('output');
  const editor = createProjectAutosave(api, initial, phase => {
    message.textContent = phase === 'conflict' || phase === 'error'
      ? (language === 'ar' ? 'تعذّر حفظ التقدّم. أعيدوا تحميل الصفحة.' : 'שמירת ההתקדמות נכשלה. טענו את הדף מחדש.')
      : '';
  }, { delay: 100 });
  frame.addEventListener('load', () => {
    frame.before(message);
    frame.contentWindow.connectPresentation?.(state.presentationProgress, progress => {
      state.presentationProgress = progress;
      editor.edit(state, initial.status);
    });
  });
  return editor;
}
