// Manual release is limited to the current number of owned Pokémon and at most five.
export function releaseCountOptions(ownedCount){
 if(!Number.isSafeInteger(ownedCount)||ownedCount<0)return [];
 return Array.from({length:Math.min(5,ownedCount)},(_,i)=>i+1);
}
export function chooseRandomPokemon(items,count,randomIndex=max=>{
 const random=new Uint32Array(1);
 // Rejection sampling avoids modulo bias.
 const bound=Math.floor(0x100000000/max)*max;
 do{globalThis.crypto.getRandomValues(random);}while(random[0]>=bound);
 return random[0]%max;
}){
 if(!Array.isArray(items)||!releaseCountOptions(items.length).includes(count))throw new RangeError('Invalid release count');
 const pool=[...items];
 for(let i=pool.length-1;i>0;i--){
  const j=randomIndex(i+1);
  if(!Number.isInteger(j)||j<0||j>i)throw new RangeError('Invalid random index');
  [pool[i],pool[j]]=[pool[j],pool[i]];
 }
 return pool.slice(0,count);
}
