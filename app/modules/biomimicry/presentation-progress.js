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
  // Keep scrolling on the outer page, including after opening a rule or
  // revealing the practice answer. Measure content, never the frame itself.
  let observer;
  frame.addEventListener('load', () => {
    observer?.disconnect();
    const page = frame.contentDocument?.querySelector('.page');
    if (page) {
      frame.style.display = 'block';
      const resize = () => {
        frame.style.height = Math.ceil(page.getBoundingClientRect().bottom + 2) + 'px';
      };
      observer = new ResizeObserver(resize);
      observer.observe(page);
      resize();
    }
    frame.before(message);
    frame.contentWindow.connectPresentation?.(state.presentationProgress, progress => {
      state.presentationProgress = progress;
      editor.edit(state, initial.status);
    });
  });
  return editor;
}
