// routes/huntRank.js
// 주간 사냥 랭킹 (game/huntrank.js · lib/huntRank.js)
//   GET  /api/hunt-rank?page=1   이번 주 순위 · 지난주 1~3위 · 지난주 내 순위와 보상
//   POST /api/hunt-rank/claim    지난주 순위 보상 받기

const express = require('express');
const verifyToken = require('../middleware/auth');
const { handle } = require('../lib/http');
const huntRank = require('../lib/huntRank');

const router = express.Router();
router.use(verifyToken);

router.get('/', handle('랭킹을 불러오지 못했습니다.', (req) =>
  huntRank.board(req.user.userId, Math.min(10000, Math.max(1, parseInt(req.query.page, 10) || 1)))));
router.post('/claim', handle('순위 보상을 받지 못했습니다.', async (req) => {
  const out = await huntRank.claim(req.user.userId);
  return { message: `지난주 ${out.rank}위 보상을 받았습니다.`, ...out };
}));

module.exports = router;
