"""Adapt pinned upstream acceptance fixtures to the central app's approved new gallery.

Historical bg2 remains a real legacy restore fixture. New selections use the
shared IDs and compare printed image pixels with the actual uploaded assets.
No assertions are skipped; source-only drafts tests remain untouched.
"""
import sys
from pathlib import Path


def replace_once(text, old, new):
    if text.count(old) != 1:
        raise RuntimeError(f"Upstream fixture changed: {old}")
    return text.replace(old, new, 1)


kind = sys.argv[1]
if kind == "layout":
    path = Path("tests/poster-layout-design.browser.py")
    text = path.read_text()
    old = r"assert ids==sorted([p.stem for p in Path('poster-backgrounds/webp').glob('*.webp')],key=lambda id:[(1,int(p)) if p.isdigit() else (0,p.lower()) for p in re.split(r'(\d+)',id)])"
    # This exact expected list is also independently checked against assignments.json.
    text = replace_once(text, old, "assert ids == [f'shared-bg{n}' for n in range(1, 15)], ids")
    text = replace_once(text, "Image.open('poster-backgrounds/webp/'+id+'.webp')", "Image.open('../app/assets/poster-background-uploads/'+id.removeprefix('shared-')+'.webp')")
    # Keep the first draft and its legacyVersion assertion unchanged.
    text = text.replace("data-background-id=bg2", "data-background-id=shared-bg2")
    text = text.replace("data-saved-background-id=bg2", "data-saved-background-id=shared-bg2")
elif kind == "cloud":
    path = Path("tests/poster-cloud.browser.py")
    text = path.read_text()
    old_path = '"poster-backgrounds/versions/" + hashlib.sha256(Path("poster-backgrounds/webp/bg3.webp").read_bytes()).hexdigest() + ".webp"'
    if text.count(old_path) != 2:
        raise RuntimeError("Upstream cloud background expectations changed")
    text = text.replace(old_path, '"../assets/poster-background-uploads/bg3.webp"')
    text = text.replace('"bg3"', '"shared-bg3"')
    # The shared entry now accepts an optional roster before opening the editor.
    # Keep the blank-roster and subsequent editable participant-slot assertions.
    text = replace_once(
        text,
        'expect(student.get_by_label("שמות חברי הקבוצה, מופרדים בפסיקים")).to_have_count(0)',
        'expect(student.get_by_label("שמות חברי הקבוצה, מופרדים בפסיקים")).to_be_visible()\n'
        '    expect(student.get_by_label("שמות חברי הקבוצה, מופרדים בפסיקים")).to_be_editable()\n'
        '    expect(student.get_by_label("שמות חברי הקבוצה, מופרדים בפסיקים")).to_have_value("")',
    )
elif kind == "submit":
    path = Path("tests/poster-submit-logo.browser.py")
    text = path.read_text()
    text = replace_once(text, "for bg in ['bg1','bg2','bg3','bg4']:", "for bg in ['shared-bg1','shared-bg2','shared-bg3','shared-bg4']:")
    # The pinned fixtures deliberately leave some answers blank. Acknowledge only the new warning.
    text = replace_once(
        text,
        "def context(browser):\n",
        "incomplete_warnings = []\n"
        "def handle_dialog(dialog):\n"
        "    if dialog.type == 'confirm' and dialog.message in (\n"
        "        'חלק מהשדות בפוסטר עדיין ריקים. לשלוח אותו בכל זאת?',\n"
        "        'بعض حقول الملصق فارغة. هل تريدون إرساله الآن؟',\n"
        "    ):\n"
        "        incomplete_warnings.append(dialog.message)\n"
        "        dialog.accept()\n"
        "    else:\n"
        "        dialog.dismiss()\n\n"
        "def context(browser):\n",
    )
    text = replace_once(text, "c.route('**/*',handle);return c", "c.route('**/*',handle);c.on('dialog',handle_dialog);return c")
    text = replace_once(
        text,
        "assert len(receipts)==1 and posters[ids[0]]['state']['media']['main']==hash_",
        "assert incomplete_warnings == ['חלק מהשדות בפוסטר עדיין ריקים. לשלוח אותו בכל זאת?']\n"
        "    assert len(receipts)==1 and posters[ids[0]]['state']['media']['main']==hash_",
    )
    # Approved toolbar change: send and PDF moved from the fill panel to the top toolbar (edit | design | send | PDF).
    # The pinned assertion that the toolbar has no PDF button encoded the old placement; it now asserts the new one
    # (exactly one visible PDF button, directly after send, same size as the other tools) - stricter, not skipped.
    text = replace_once(
        text,
        "assert student.locator('#toolbar').get_by_role('button',name=re.compile('PDF')).count()==0",
        "assert student.locator('#toolbar').get_by_role('button',name=re.compile('PDF')).count()==1\n"
        "    assert student.locator('#toolbar #poster-submit + #poster-pdf').count()==1\n"
        "    assert student.locator('#sp #poster-submit, #sp #poster-pdf').count()==0\n"
        "    assert student.locator('#toolbar .tb-tool').evaluate_all(\"(tools)=>new Set(tools.map(t=>t.offsetWidth+'x'+t.offsetHeight)).size===1\")",
    )
else:
    raise ValueError(kind)
if kind in ("cloud", "submit"):
    # Keep the upstream code-entry, language-switch and toolbar assertions.
    text = text.replace("קוד הפוסטר", "קוד הקבוצה").replace("رمز الملصق", "رمز المجموعة")
compile(text, str(path), "exec")
path.write_text(text)
