export const TIMELINE_MIN_EVENT_GAP = 3.15;
const TIMELINE_MAX_EVENT_GAP = 9.2;

type DatedEvent = Pick<ArchiveEvent, 'year'>;
export function eventYear(ev: DatedEvent) {
  return ev.year;
}

export function lerp(a: number, b: number, t: number){
  return a + (b - a) * t;
}

// Keep events in the same year independently reachable. Large year gaps are
// compressed, and the empty tail still extends to the end of the archive.
export function createTimelineAxis(events: readonly DatedEvent[], lastYearInRange: number, overviewSpan: number) {
  const positions: number[] = [];
  let pos = 0;
  for (const [i, event] of events.entries()) {
    if (i > 0) {
      const gap = event.year - events[i - 1].year;
      pos += Math.max(TIMELINE_MIN_EVENT_GAP, Math.min(TIMELINE_MAX_EVENT_GAP, gap));
    }
    positions.push(pos);
  }
  const last = events[events.length - 1];
  const span = last
    ? Math.max(pos, overviewSpan + 6) + Math.max(0, lastYearInRange - last.year)
    : overviewSpan;
  const getTimelineAxisSpan = () => Math.max(span, 1);

  function seqToTimelinePos(seq: number){
    if(!positions.length) return 0;
    const lastIdx = positions.length - 1;
    if(seq >= lastIdx){
      const extraSeq = seq - lastIdx;
      return positions[lastIdx] + extraSeq * TIMELINE_MAX_EVENT_GAP;
    }
    const lo = Math.max(0, Math.min(lastIdx, Math.floor(seq)));
    const hi = Math.max(0, Math.min(lastIdx, Math.ceil(seq)));
    if(lo === hi) return positions[lo];
    const t = seq - lo;
    return lerp(positions[lo], positions[hi], t);
  }

  function timelinePosToSeq(pos: number){
    if(!positions.length) return 0;
    const lastIdx = positions.length - 1;
    const lastPos = positions[lastIdx];

    if(pos >= lastPos){
      const extraPos = pos - lastPos;
      return lastIdx + extraPos / Math.max(TIMELINE_MAX_EVENT_GAP, 0.0001);
    }

    const clamped = Math.max(0, pos);
    if(clamped <= positions[0]) return 0;

    for(let i = 0; i < lastIdx; i++){
      const p1 = positions[i];
      const p2 = positions[i + 1];
      if(clamped <= p2){
        const span = Math.max(p2 - p1, 0.0001);
        const t = (clamped - p1) / span;
        return i + t;
      }
    }

    return lastIdx;
  }

  function yearToTimelinePos(year: number){
    return seqToTimelinePos(yearToSeq(year));
  }

  function seqToYear(seq: number){
    if(!events.length) return lastYearInRange;
    const lastIdx = events.length - 1;
    if(seq >= lastIdx){
      const lastYear = eventYear(events[lastIdx]);
      if(seq === lastIdx) return lastYear;
      // Linear extension beyond last event
      const extraSeq = seq - lastIdx;
      return lastYear + extraSeq * TIMELINE_MAX_EVENT_GAP;
    }
    const lo = Math.max(0, Math.min(lastIdx, Math.floor(seq)));
    const hi = Math.max(0, Math.min(lastIdx, Math.ceil(seq)));
    if(lo === hi) return eventYear(events[lo]);
    const t = seq - lo;
    const y1 = eventYear(events[lo]);
    const y2 = eventYear(events[hi]);
    return y1 + (y2 - y1) * t;
  }

  function yearToSeq(year: number){
    if(!events.length) return 0;
    const firstYear = eventYear(events[0]);
    const lastYear = eventYear(events[events.length - 1]);
    if(year <= firstYear) return 0;
    if(year >= lastYear){
      // Extend linearly beyond last event toward lastYearInRange
      const lastSeq = events.length - 1;
      if(lastYear >= lastYearInRange) return lastSeq;
      return lastSeq + (year - lastYear) / TIMELINE_MAX_EVENT_GAP;
    }

    for(let i = 0; i < events.length - 1; i++){
      const y1 = eventYear(events[i]);
      const y2 = eventYear(events[i + 1]);
      if(year <= y2){
        const span = Math.max(y2 - y1, 0.0001);
        const t = Math.max(0, Math.min(1, (year - y1) / span));
        return i + t;
      }
    }

    return events.length - 1;
  }

  return { getTimelineAxisSpan, seqToTimelinePos, timelinePosToSeq, yearToTimelinePos, seqToYear };
}
