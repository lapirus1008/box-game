// routes/quests.js
// 광장 NPC 퀘스트 (game/quests.js · game/story.js · lib/quests.js)
//   GET  /api/quests                    메인 · 서브 · 반복 목록과 진행 + 받지 않은 지난주 랭킹 보상(rankReward)
//   GET  /api/quests/story              지금까지 본 이야기 (장마다 처음 · 끝)
//   POST /api/quests/visit {key}        들르기 단계 통과 (talk 퀘스트 창 · rank 랭킹)
//   POST /api/quests/claim {type, key}  보상 받기 (type: main · sub · day · week · loop · final)
//   POST /api/quests/pass               운영자만: 지금 메인 단계를 완료 처리 (이야기를 끝까지 빨리 확인하려고)

const express = require('express');
const db = require('../db');
const verifyToken = require('../middleware/auth');
const { HttpError, handle } = require('../lib/http');
const quests = require('../lib/quests');
const huntRank = require('../lib/huntRank');
const { isAdminUser } = require('../lib/admin');
const hunt = require('../lib/hunt');

const router = express.Router();
router.use(verifyToken);

router.get('/', handle('퀘스트를 불러오지 못했습니다.', async (req) => {
  const id = req.user.userId;
  const [view, level] = await Promise.all([quests.view(db, id), huntRank.levelOf(db, id)]);
  const last = await huntRank.lastWeekOf(db, id, level);
  return { quests: view, rankReward: last && last.claimable ? last : null };
}));
router.get('/story', handle('이야기를 불러오지 못했습니다.', async (req) => ({ story: await quests.story(db, req.user.userId) })));
router.post('/visit', handle('퀘스트를 저장하지 못했습니다.', async (req) => ({ quests: await quests.visit(req.user.userId, String((req.body || {}).key || '')) })));
router.post('/pass', handle('처리하지 못했습니다.', async (req) => {
  if (!await isAdminUser(req.user.userId)) throw new HttpError(404, '없는 기능입니다.');
  return { quests: await quests.pass(req.user.userId) };
}));
router.post('/claim', handle('퀘스트 보상을 받지 못했습니다.', async (req) => {
  const { type, key } = req.body || {};
  const out = await quests.claim(req.user.userId, String(type || ''), String(key || ''));
  hunt.setQuest(req.user.userId, out.quests.main);
  // 완주 이름표를 광장에 바로 보이게
  if (out.claimed.title) require('../lib/lobby').refreshPlayer(req.user.userId).catch(() => {});
  return { message: '퀘스트 보상을 받았습니다.', ...out };
}));

module.exports = router;
