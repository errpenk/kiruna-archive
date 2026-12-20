// Chapter 5, Figure 44. Preserve the archived topic aggregates as a set.
// Source: a447470:data/discourse.json, Reddit reply charts, tables and keywords. No row scores are inferred.
export const thesisTopics = {
  'Relocation': {records:252, total:252, pos:25, neu:82, neg:145, compound:-0.315},
  'Place name': {records:215, total:215, pos:59, neu:139, neg:17, compound:0.16},
  'Mining/Industry': {records:149, total:149, pos:22, neu:91, neg:36, compound:-0.082},
  'Climate/Nature': {records:142, total:142, pos:52, neu:65, neg:25, compound:0.111},
  'Tourism': {records:78, total:78, pos:31, neu:41, neg:6, compound:0.282},
  'Sami Culture': {records:36, total:36, pos:12, neu:21, neg:3, compound:0.25},
  'Aerospace': {records:29, total:29, pos:8, neu:15, neg:6, compound:0.073},
  'N. Sweden Life': {records:6, total:6, pos:5, neu:1, neg:0, compound:0.512},
};

export const thesisCharts = {
  'rr-sent-donut': {"labels": ["Positive", "Neutral", "Negative"], "datasets": [{"data": [222, 469, 216]}], "measure": "count"},
  'rr-likes-bar': {"labels": ["Negative", "Neutral", "Positive"], "datasets": [{"data": [25.14, 15.22, 17.13]}], "measure": "Avg Likes"},
};

export const thesisKeywords = {
  'All Topics': [{w:'kiruna',c:164}, {w:'mine',c:156}, {w:'sweden',c:154}, {w:'town',c:127}, {w:'church',c:120}, {w:'city',c:119}, {w:'mining',c:100}, {w:'move',c:93}, {w:'people',c:82}, {w:'moving',c:81}, {w:'moved',c:77}, {w:'north',c:68}, {w:'northern',c:55}, {w:'swedish',c:55}, {w:'winter',c:50}, {w:'ore',c:48}, {w:'ice',c:48}, {w:'lithium',c:48}, {w:'iron',c:47}, {w:'reindeer',c:35}],
  'Relocation': [{w:'church',c:101}, {w:'move',c:70}, {w:'moved',c:67}, {w:'moving',c:63}, {w:'city',c:63}, {w:'town',c:49}, {w:'mine',c:30}, {w:'buildings',c:24}, {w:'house',c:20}, {w:'forced',c:18}],
  'Mining/Industry': [{w:'mine',c:111}, {w:'mining',c:57}, {w:'ore',c:45}, {w:'iron',c:39}, {w:'town',c:39}, {w:'city',c:29}, {w:'mines',c:21}, {w:'rare',c:18}, {w:'company',c:17}, {w:'whole',c:14}],
  'Climate/Nature': [{w:'lithium',c:33}, {w:'winter',c:27}, {w:'brine',c:27}, {w:'snow',c:22}, {w:'summer',c:19}, {w:'sweden',c:19}, {w:'water',c:17}, {w:'mining',c:17}, {w:'ice',c:16}, {w:'mosquitos',c:16}],
  'Tourism': [{w:'northern',c:22}, {w:'lights',c:21}, {w:'went',c:14}, {w:'visited',c:13}, {w:'ice',c:13}, {w:'people',c:12}, {w:'sun',c:11}, {w:'trip',c:10}, {w:'tourists',c:10}, {w:'winter',c:9}],
  'Sami Culture': [{w:'reindeer',c:29}, {w:'moose',c:16}, {w:'meat',c:9}, {w:'road',c:8}, {w:'keep',c:8}, {w:'finnish',c:7}, {w:'good',c:6}, {w:'car',c:6}, {w:'sami',c:5}, {w:'swedes',c:5}],
  'Aerospace': [{w:'launch',c:18}, {w:'rocket',c:15}, {w:'space',c:9}, {w:'student',c:6}, {w:'kiruna',c:6}, {w:'time',c:6}, {w:'sweden',c:6}, {w:'little',c:6}, {w:'western',c:6}, {w:'expensive',c:6}],
  'Positive': [{w:'good',c:30}, {w:'beautiful',c:30}, {w:'nice',c:23}, {w:'place',c:23}, {w:'summer',c:21}, {w:'winter',c:21}, {w:'went',c:20}, {w:'northern',c:20}, {w:'lights',c:18}, {w:'visit',c:15}],
  'Negative': [{w:'move',c:85}, {w:'moving',c:72}, {w:'moved',c:64}, {w:'forced',c:38}, {w:'lithium',c:32}, {w:'brine',c:27}, {w:'destroy',c:22}, {w:'process',c:17}, {w:'extraction',c:11}, {w:'bad',c:10}],
  'Neutral': [{w:'swedish',c:48}, {w:'years',c:48}, {w:'north',c:44}, {w:'ore',c:43}, {w:'iron',c:38}, {w:'buildings',c:35}, {w:'new',c:33}, {w:'plan',c:28}, {w:'project',c:25}, {w:'company',c:22}],
};

export const thesisRanking = [{w:'kiruna',c:164}, {w:'mine',c:156}, {w:'sweden',c:154}, {w:'town',c:127}, {w:'church',c:120}, {w:'city',c:119}, {w:'mining',c:100}, {w:'move',c:93}, {w:'people',c:82}, {w:'moving',c:81}, {w:'moved',c:77}, {w:'north',c:68}, {w:'years',c:63}, {w:'northern',c:55}, {w:'swedish',c:55}, {w:'live',c:41}, {w:'winter',c:50}, {w:'ore',c:48}, {w:'ice',c:48}, {w:'lithium',c:48}, {w:'iron',c:47}, {w:'buildings',c:36}, {w:'train',c:40}, {w:'lights',c:36}, {w:'reindeer',c:35}];
