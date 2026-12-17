import { Adventure, EncounterGroup, LogEntry, PlayerEncounter, EncounterStatus } from './types';
export const uid = () => Math.random().toString(36).slice(2,10);
export const logEvent = (a:Adventure,text:string,kind:LogEntry['kind']):Adventure => ({...a,updatedAt:Date.now(),log:[{id:uid(),at:Date.now(),text,kind},...a.log].slice(0,250)});
export function caughtByPlayer(a:Adventure,playerId:string){
 const ids=new Set<number>();
 a.encounters.forEach(g=>g.players.forEach(p=>{if(p.playerId===playerId&&p.pokemonId&&(p.status==='caught'||(p.wasCaught&&p.status!=='dead')))ids.add(p.pokemonId)}));
 return ids;
}
export function eligiblePool(a:Adventure,area:string,playerId:string,poolOverride:number[]=[]){return poolOverride.filter(id=>!caughtByPlayer(a,playerId).has(id));}
export function newGroup(a:Adventure,area:string):EncounterGroup{return {id:uid(),area,createdAt:Date.now(),resolved:false,players:a.players.map(p=>({playerId:p.id,pokemonId:null,status:'pending',nickname:'',rerolls:0,history:[]}))};}
export function setPlayerResult(a:Adventure,groupId:string,playerId:string,pokemonId:number,pokemonName=`Pokémon #${pokemonId}`):Adventure{
 const group=a.encounters.find(g=>g.id===groupId);if(!group)return a;const old=group.players.find(p=>p.playerId===playerId);if(!old)return a;
 const wasReroll=old.pokemonId!==null;const updated={...old,pokemonId,pokemonLabel:pokemonName,status:'pending' as const,reason:undefined,responsiblePlayerId:undefined,previousStatus:undefined,rerolls:old.rerolls+(wasReroll?1:0),history:[...old.history,pokemonId]};
 const encounters=a.encounters.map(g=>g.id===groupId?{...g,players:g.players.map(p=>p.playerId===playerId?updated:p),resolved:false}:g);
 const player=a.players.find(p=>p.id===playerId)?.name||'Player';return logEvent({...a,encounters},`${player} ${wasReroll?'rerolled':'rolled'} ${pokemonName} in ${group.area}.`,wasReroll?'reroll':'roll');
}
export function updateStatus(a:Adventure,groupId:string,playerId:string,status:'caught'|'missed'|'dead'|'boxed',nickname?:string,pokemonName='their Pokémon',responsiblePlayerId?:string,reason?:string):Adventure{
 const g=a.encounters.find(x=>x.id===groupId);if(!g)return a;const person=a.players.find(p=>p.id===playerId)?.name||'Player';
 let encounters=a.encounters.map(x=>x.id===groupId?{...x,players:x.players.map(p=>p.playerId===playerId?{...p,status,nickname:nickname??p.nickname,wasCaught:status==='caught'?true:p.wasCaught}:p)}:x);
 let text=`${person} marked ${pokemonName} ${status} in ${g.area}.`;let kind:LogEntry['kind']=status==='dead'?'death':status==='missed'?'miss':'catch';
 if(status==='missed'){
  encounters=encounters.map(x=>x.id===groupId?{...x,resolved:true,players:x.players.map(p=>({...p,previousStatus:p.status,status:'unusable' as const,responsiblePlayerId:playerId,reason:`${person} missed the encounter.`}))}:x);
  text=`${person} missed ${pokemonName} in ${g.area}. All linked Pokémon are unusable.`;
 }else if(status==='dead'){
  const killer=a.players.find(p=>p.id===responsiblePlayerId)?.name||person;
  encounters=encounters.map(x=>x.id===groupId?{...x,resolved:true,players:x.players.map(p=>({...p,previousStatus:p.status,status:'dead' as const,responsiblePlayerId:responsiblePlayerId||playerId,reason:reason?.trim()||`${pokemonName} fainted.`}))}:x);
  text=`${pokemonName} belonging to ${person} fainted in ${g.area}. ${killer} was recorded as responsible. The entire linked group has died.`;
 }else if(status==='caught'){
  const fresh=encounters.find(x=>x.id===groupId)!;const allDone=fresh.players.every(p=>['caught','missed','dead','unusable'].includes(p.status));encounters=encounters.map(x=>x.id===groupId?{...x,resolved:allDone}:x);
 }
 return logEvent({...a,encounters},text,kind);
}
export function reverseGroupDeath(a:Adventure,groupId:string):Adventure{
 const g=a.encounters.find(x=>x.id===groupId);if(!g)return a;
 const encounters=a.encounters.map(x=>x.id===groupId?{...x,resolved:false,players:x.players.map(p=>p.status==='dead'?{...p,status:p.previousStatus&&p.previousStatus!=='dead'?p.previousStatus:(p.wasCaught?'caught':'pending'),previousStatus:undefined,responsiblePlayerId:undefined,reason:undefined}:p)}:x);
 return logEvent({...a,encounters},`The linked death in ${g.area} was reversed. Pokémon statuses were restored.`,'system');
}
export function renamePlayer(a:Adventure,playerId:string,name:string):Adventure{
 const old=a.players.find(p=>p.id===playerId);if(!old||!name.trim())return a;const players=a.players.map(p=>p.id===playerId?{...p,name:name.trim()}:p);return logEvent({...a,players},`${old.name} was renamed to ${name.trim()}.`,'system');
}
export function makeAdventure(names:string[]):Adventure{
 const colors=['#a78bfa','#38bdf8','#fb923c','#4ade80','#f472b6','#facc15'];const players=names.map((name,i)=>({id:uid(),name:name.trim()||`Player ${i+1}`,color:colors[i%colors.length]}));
 return {id:uid()+uid().slice(0,4),title:'Paldea Soul Link',game:'Pokémon Violet',players,encounters:[],log:[{id:uid(),at:Date.now(),text:`Adventure created with ${players.length} players.`,kind:'system'}],currentArea:'Starter Selection',createdAt:Date.now(),updatedAt:Date.now()};
}
export function replacePlayerPokemon(a:Adventure,groupId:string,playerId:string,pokemonId:number,pokemonName:string,previousName:string):Adventure{
 const group=a.encounters.find(g=>g.id===groupId);if(!group)return a;const player=a.players.find(p=>p.id===playerId)?.name||'Player';const encounters=a.encounters.map(g=>g.id===groupId?{...g,players:g.players.map(p=>p.playerId===playerId?{...p,pokemonId,pokemonLabel:pokemonName,nickname:'',history:[...p.history,pokemonId]}:p)}:g);return logEvent({...a,encounters},`${player} manually changed ${previousName} to ${pokemonName} in ${group.area}.`,'system');
}
