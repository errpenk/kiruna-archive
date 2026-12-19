import { createTimelineAxis } from '../src/site/timeline/axis.ts';
import { section } from './view-source.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import vm from 'node:vm';

const canvas = await section('timeline','02-canvas');

test('overview lanes leave a gutter and never force overlapping text into a full lane', () => {
  const ui = {};
  vm.runInNewContext(canvas,ui);
  const items = [0,30,60,90,100,130,160].map(x=>({x}));
  ui.assignVisibleLanes(items,3,100);
  assert.deepEqual(items.map(item=>item.lane),[0,1,2,-1,0,1,2]);
});

test('panning keeps distinct positions between events that share the same year', () => {
  const ui = {
    EVS:[2018,2019,2019,2019,2020].map(year=>({year})),
    evFractionalYear:ev=>ev.year,
    getTimelineAxisSpan:()=>40,
    timelinePosToSeq:pos=>pos/10,
    seqToTimelinePos:seq=>seq*10,
    ypv:10,
    animateToPosition:pos=>ui.clampCenter(pos)
  };
  ui.seqToYear = createTimelineAxis(ui.EVS, 2035, 10).seqToYear;
  vm.runInNewContext(canvas,ui);
  ui.clampCenter(10);
  ui.animatePanByPosition(4);
  assert.equal(ui.centerYear,2019);
  assert.equal(ui.centerSeq,1.4);
  ui.animatePanByPosition(4);
  assert.equal(ui.centerSeq,1.8);
  ui.animatePanByPosition(-4);
  assert.equal(ui.centerSeq,1.4);
  ui.animatePanByPosition(100);
  assert.equal(ui.centerSeq,3.5);
});

test('timeline positions round-trip across duplicate years and long gaps', () => {
  const events = [1900,1900,1910,2000].map(year => ({year}));
  const axis = createTimelineAxis(events, 2035, 12);
  for (const seq of [0,0.5,1,1.8,2,3,3.2]) {
    const pos = axis.seqToTimelinePos(seq);
    assert.ok(Math.abs(axis.timelinePosToSeq(pos) - seq) < 1e-8);
  }
  assert.equal(axis.seqToYear(0.5), 1900);
  assert.ok(axis.seqToTimelinePos(1) > axis.seqToTimelinePos(0));
  assert.equal(axis.yearToTimelinePos(2035), axis.getTimelineAxisSpan());
  assert.equal(createTimelineAxis([],2035,12).getTimelineAxisSpan(), 12);
});
