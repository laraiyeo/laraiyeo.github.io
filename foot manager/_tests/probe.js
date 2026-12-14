const h=require("./h.js"); const gs=h.req("src/utils/gameState.js"); const A=gs.gameActions;
(async()=>{ let s=await h.career("Premier League","Tottenham");
const p=s.ground.plots.find(p=>p.owned&&!p.building);
s=gs.gameReducer(s,{type:A.BUILD_ON_PLOT,payload:{plotId:p.id,type:"bar"}});
for(let i=0;i<14;i++){ const b=s.ground.plots.find(q=>q.id===p.id).building; console.log(s.currentWeek, JSON.stringify(b.work), b.level, s.clubMeta.lastWeekKey);
 if(s.currentWeek===5 && !b.work) s=gs.gameReducer(s,{type:A.UPGRADE_BUILDING,payload:{plotId:p.id}});
 s=h.playWeek(s).s; }
})();
