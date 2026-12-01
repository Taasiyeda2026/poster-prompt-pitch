export function groupEntryControls({element, button, request, language, onCreated, onError, newToken, hubUrl}) {
  const L = (he, ar) => language() === 'ar' ? ar : he;
  function action(label, parent, perform) {
    button(label, async event => {
      const control = event.currentTarget;
      control.disabled = true;
      try { await perform(); }
      catch (error) { onError(error); }
      finally { control.disabled = false; }
    }, parent);
  }
  return {
    create(row, activityId) {
      const input = {activityId, requestId:crypto.randomUUID(), ticket:newToken(), session:newToken(), participants:[]};
      action(L('יצירת קבוצה','إنشاء مجموعة'), row, async () => {
        await request('staff_create', input);
        await onCreated(activityId);
      });
    },
    share(card, bar, id) {
      const output = element('output', '', card);
      action(L('קישור וקוד לקבוצה','رابط ورمز المجموعة'), bar, async () => {
        const {entryKey, pin} = await request('entry_link', {id});
        const url = new URL(hubUrl, location.origin);
        url.searchParams.set('mode', 'cloud');
        if (language()==='ar') url.searchParams.set('lang','ar');
        url.hash = new URLSearchParams({group:id,key:entryKey}).toString();
        output.replaceChildren();
        const link = element('a', L('קישור לקבוצה','رابط المجموعة'), output);
        link.href = url.href;
        element('span', ' · ' + pin, output).dir = 'ltr';
        await navigator.clipboard?.writeText(url.href + '\n' + pin).catch(() => {});
      });
    },
  };
}
