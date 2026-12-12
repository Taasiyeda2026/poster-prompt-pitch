import { formatResearch, fromResearch } from './workspace.js';
import { optionLabel, productIdea, productValue } from './product-options.js';

const stripPeriod = value => value?.trim().replace(/[.。]$/, '') || '';
const stripNameLimit = value => value?.replace(/\s*[–-]\s*(?:עד 4 מילים|حتى 4 كلمات)/, '') || '';

export const MAX_SPEAKERS = 8;

export function speechInputs(poster, research, product, language) {
  const values = poster.state?.values ?? {};
  const source = formatResearch(research, language);
  return {
    team: values['group-name'] || poster.state?.groupName,
    name: values['poster-project'] || product.name,
    topic: values['short-desc'] || productIdea(product, research) || product.function,
    problem: values.problem || product.problem,
    problemType: productValue(product, 'problemCategory', language),
    organism: values.organism || source.organism,
    habitat: fromResearch(research.organism?.habitatName, language) || fromResearch(research.organism?.habitat, language),
    ability: research.helps || source.abilities || source.principle,
    system: values.system || source.system,
    mechanism: values.mechanism || source.mechanism,
    function: values.function || research.helps || source.abilities,
    solution: values.solution || product.natureLink || product.physicalMechanism,
    productType: values['solution-type'] || product.productType,
    imitation: optionLabel(product, 'natureLink', language).replace(/^(?:ב|في )/, '') || product.natureLink,
    outcome: values.product || productValue(product, 'function', language),
    insight: values.conclusion || poster.state?.biomimicryReview?.improvements || research.summary || source.principle,
  };
}

export function speechSegments(content, inputs, language) {
  return content.parts.flatMap(part => part.lines.map((line, index) => ({
    id: part.id + '-' + index,
    part: part.id,
    title: part.title[language],
    text: line[language].replace(/\{\{(\w+)\}\}/g, (_, key) =>
      stripPeriod(inputs[key]) || '(' + stripNameLimit(content.placeholders[key][language]) + ')'),
  })));
}

export function normalizeDisplayLine(text) {
  return String(text ?? '').replace(/\s*\n+\s*/g, ' ').trim();
}

export function segmentText(segment, edits, language) {
  const stored = edits?.[segment.id]?.[language];
  return typeof stored === 'string' ? stored : normalizeDisplayLine(segment.text);
}

export function resolveSegments(segments, edits, language) {
  return segments.map(segment => ({
    ...segment,
    text: segmentText(segment, edits, language),
  }));
}

export function speechParts(content, segments, edits, language) {
  return content.parts.map((part, index) => {
    const partSegs = segments.filter(segment => segment.part === part.id);
    const resolved = resolveSegments(partSegs, edits, language);
    return {
      id: part.id,
      number: index + 1,
      title: part.title[language],
      segments: resolved,
      text: resolved.map(item => item.text).filter(text => text.length > 0).join('\n'),
    };
  });
}

export function applyPartText(partSegments, rawText, edits, language) {
  const normalized = String(rawText ?? '').replace(/\r\n?/g, '\n');
  let chunks = normalized.split('\n').map(line => line.trim()).filter(Boolean);
  const count = partSegments.length;
  if (chunks.length < count && chunks.length > 0) {
    const splitSentences = chunks.flatMap(line => line.split(/(?<=[.!?؟])\s+/).map(s => s.trim()).filter(Boolean));
    if (splitSentences.length > chunks.length) chunks = splitSentences;
  }
  if (chunks.length > count) {
    chunks = [...chunks.slice(0, count - 1), chunks.slice(count - 1).join(' ')];
  }
  partSegments.forEach((segment, index) => {
    const next = chunks[index] ?? '';
    (edits[segment.id] ??= {})[language] = next;
  });
}

export function wordCount(text) {
  const trimmed = String(text ?? '').trim();
  return trimmed ? trimmed.split(/\s+/).filter(Boolean).length : 0;
}

export function estimateSpeakingSeconds(text) {
  const words = wordCount(text);
  if (!words) return 0;
  return Math.max(1, Math.round(words / 1.85 + 0.45));
}

export function totalSpeakingSeconds(lines) {
  const totalWords = lines.reduce((sum, line) => sum + wordCount(line.text), 0);
  const activeLines = lines.filter(line => wordCount(line.text) > 0).length;
  if (!totalWords) return 0;
  return Math.max(1, Math.round(totalWords / 1.85 + activeLines * 0.35));
}

export function formatDuration(seconds, language) {
  const safe = Math.max(0, Math.round(seconds));
  if (safe < 60) {
    return language === 'ar' ? `${safe} ثانية` : `${safe} שניות`;
  }
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  const padded = String(secs).padStart(2, '0');
  return language === 'ar' ? `${mins}:${padded} د` : `${mins}:${padded} דק׳`;
}

export function normalizeParticipants(participants) {
  return (Array.isArray(participants) ? participants : [])
    .filter(name => typeof name === 'string' && name.trim())
    .map(name => name.trim())
    .slice(0, MAX_SPEAKERS);
}

/**
 * Balanced contiguous partitioning of whole sentences across 1..8 speakers
 * by text length and estimated speaking time.
 * Preserves exact order, never omits/duplicates/mutates lines, and splits
 * content categories freely when needed for balanced presentation turns.
 */
export function speakerParts(segments, participants) {
  const cleanNames = normalizeParticipants(participants);
  const requestedCount = Math.min(MAX_SPEAKERS, Math.max(1, cleanNames.length || (Array.isArray(participants) ? participants.length : 1)));
  const names = Array.from({ length: requestedCount }, (_, i) => cleanNames[i] || participants?.[i] || '');
  const totalLines = segments.length;

  if (requestedCount === 1 || totalLines === 0) {
    return [{ name: names[0], lines: [...segments] }];
  }

  const activeIndices = [];
  segments.forEach((segment, index) => {
    if (wordCount(segment.text) > 0) activeIndices.push(index);
  });
  const usable = activeIndices.length ? activeIndices.map(i => segments[i]) : segments;
  const n = usable.length;
  const k = Math.min(requestedCount, n);

  const weights = usable.map(line => Math.max(1, wordCount(line.text) + 1));
  const prefix = [0];
  for (let i = 0; i < n; i++) prefix.push(prefix[i] + weights[i]);
  const totalWeight = prefix[n];
  const target = totalWeight / k;

  const INF = Number.POSITIVE_INFINITY;
  const dp = Array.from({ length: k + 1 }, () => Array(n + 1).fill(INF));
  const split = Array.from({ length: k + 1 }, () => Array(n + 1).fill(0));
  dp[0][0] = 0;

  for (let g = 1; g <= k; g++) {
    for (let end = g; end <= n - (k - g); end++) {
      for (let start = g - 1; start < end; start++) {
        if (dp[g - 1][start] === INF) continue;
        const blockWeight = prefix[end] - prefix[start];
        const diff = blockWeight - target;
        let cost = diff * diff;
        // Avoid giving any speaker a tiny 1-line opener like "שלום," by itself when lines allow.
        if (end - start === 1 && wordCount(usable[start].text) <= 2 && n > k) {
          cost += target * target * 4;
        }
        // Gentle preference for keeping natural section transitions when balance is close.
        if (start > 0 && usable[start].part === usable[start - 1].part) {
          cost += target * 0.08;
        }
        const candidate = dp[g - 1][start] + cost;
        if (candidate < dp[g][end]) {
          dp[g][end] = candidate;
          split[g][end] = start;
        }
      }
    }
  }

  const ranges = Array(k);
  let cursor = n;
  for (let g = k; g >= 1; g--) {
    const start = split[g][cursor];
    ranges[g - 1] = [start, cursor];
    cursor = start;
  }

  // Map active line ranges back onto all segments (preserving any empty segments in place).
  const buckets = Array.from({ length: requestedCount }, () => []);
  if (activeIndices.length && activeIndices.length < segments.length) {
    const speakerByActivePos = new Map();
    ranges.forEach(([start, end], speakerIdx) => {
      for (let p = start; p < end; p++) speakerByActivePos.set(activeIndices[p], speakerIdx);
    });
    let currentSpeaker = 0;
    segments.forEach((segment, idx) => {
      if (speakerByActivePos.has(idx)) currentSpeaker = speakerByActivePos.get(idx);
      buckets[currentSpeaker].push(segment);
    });
  } else {
    ranges.forEach(([start, end], speakerIdx) => {
      buckets[speakerIdx] = segments.slice(start, end);
    });
  }

  return names.map((name, index) => ({ name, lines: buckets[index] }));
}

export function buildAssignmentMap(speakers) {
  const bySegment = {};
  speakers.forEach((speaker, index) => {
    speaker.lines.forEach(line => {
      bySegment[line.id] = index;
    });
  });
  return bySegment;
}

export function sameParticipants(a, b) {
  const left = normalizeParticipants(a);
  const right = normalizeParticipants(b);
  return left.length === right.length && left.every((name, i) => name === right[i]);
}

export function resolveSpeakerPlan(resolvedSegments, participants, assignment, language = 'he') {
  const cleanNames = normalizeParticipants(participants);
  const count = Math.min(MAX_SPEAKERS, Math.max(1, cleanNames.length));
  const fallbackLabel = i => (language === 'ar' ? `طالب ${i + 1}` : `תלמיד ${i + 1}`);
  const displayNames = Array.from({ length: count }, (_, i) => cleanNames[i] || fallbackLabel(i));

  const isManual = assignment?.mode === 'manual' && assignment?.bySegment && typeof assignment.bySegment === 'object';
  const compositionChanged = Boolean(isManual && Array.isArray(assignment.participants) && !sameParticipants(assignment.participants, cleanNames));

  let bySegment;
  if (isManual) {
    const autoFallback = buildAssignmentMap(speakerParts(resolvedSegments, displayNames));
    bySegment = {};
    for (const seg of resolvedSegments) {
      const raw = assignment.bySegment[seg.id];
      const idx = Number.isInteger(raw) && raw >= 0 ? Math.min(raw, count - 1) : (autoFallback[seg.id] ?? 0);
      bySegment[seg.id] = idx;
    }
  } else {
    bySegment = buildAssignmentMap(speakerParts(resolvedSegments, displayNames));
  }

  const speakers = displayNames.map((name, index) => {
    const lines = resolvedSegments.filter(seg => bySegment[seg.id] === index && wordCount(seg.text) > 0);
    return {
      index,
      name,
      lines,
      seconds: totalSpeakingSeconds(lines),
    };
  });

  // Contiguous speaking turns in exact speech sequence for presentation practice.
  const turns = [];
  for (const seg of resolvedSegments) {
    if (!wordCount(seg.text)) continue;
    const speakerIndex = bySegment[seg.id] ?? 0;
    const last = turns.at(-1);
    if (last && last.speakerIndex === speakerIndex) {
      last.lines.push(seg);
    } else {
      turns.push({
        speakerIndex,
        name: displayNames[speakerIndex],
        lines: [seg],
      });
    }
  }
  for (const turn of turns) {
    turn.seconds = totalSpeakingSeconds(turn.lines);
  }

  const totalSeconds = totalSpeakingSeconds(resolvedSegments);
  return {
    count,
    speakers,
    turns,
    bySegment,
    totalSeconds,
    isManual,
    compositionChanged,
  };
}
