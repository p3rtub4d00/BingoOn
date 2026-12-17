(function(root){
 function gerarCartela(random=Math.random){const nums=[];for(let c=0;c<5;c++){const col=Array.from({length:15},(_,i)=>c*15+i+1);for(let i=col.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[col[i],col[j]]=[col[j],col[i]];}nums.push(col.slice(0,5));}return Array.from({length:5},(_,r)=>Array.from({length:5},(_,c)=>r===2&&c===2?0:nums[c][r]));}
 function resultado(card,drawn){const s=new Set(drawn),ok=(r,c)=>card[r][c]===0||s.has(card[r][c]);let linha=false;for(let i=0;i<5;i++)linha ||= Array.from({length:5},(_,j)=>ok(i,j)).every(Boolean)||Array.from({length:5},(_,j)=>ok(j,i)).every(Boolean);linha ||= Array.from({length:5},(_,i)=>ok(i,i)).every(Boolean)||Array.from({length:5},(_,i)=>ok(i,4-i)).every(Boolean);return{linha,cheia:card.every((row,r)=>row.every((_,c)=>ok(r,c)))};}
 const value={gerarCartela,resultado};if(typeof module==='object'&&module.exports)module.exports=value;else root.DemoBingo=value;
})(typeof window==='object'?window:{});
