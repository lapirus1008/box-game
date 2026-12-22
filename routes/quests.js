// routes/quests.js
// 광장 NPC 퀘스트 (game/quests.js · lib/quests.js)
//   GET  /api/quests                    메인 · 서브 · 반복 목록과 진행
//   POST /api/quests/claim {type, key}  보상 받기 (type: main · sub · day · week · loop)

const express = require('express');
const db = require('../db');
const verifyToken = require('../middleware/auth');
const { handle } = require('../lib/http');
const quests = require('../lib/quests');

const router = express.Router();
router.use(verifyToken);

router.get('/', handle('퀘스트를 불러오지 못했습니다.', async (req) => ({ quests: await quests.view(db, req.user.userId) })));
router.post('/claim', handle('퀘스트 보상을 받지 못했습니다.', async (req) => {
  const out = await quests.claim(req.user.userId, String(req.body.type || ''), String(req.body.key || ''));
  return { message: '퀘스트 보상을 받았습니다.', ...out };
}));

module.exports = router;
