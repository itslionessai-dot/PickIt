export type Side = "red" | "black";
export type Piece = { side: Side; king: boolean };
export type Board = (Piece | null)[][];
export type Move = { from: [number, number]; to: [number, number]; captured: [number, number][] };
const SIZE = 12;
const directions: [number, number][] = [[-1,-1],[-1,1],[1,-1],[1,1]];
const inside = (r:number,c:number) => r>=0 && r<SIZE && c>=0 && c<SIZE;
const clone = (b:Board):Board => b.map(row=>row.map(p=>p?{...p}:null));
export function initialBoard(): Board {
  const b:Board=Array.from({length:SIZE},()=>Array(SIZE).fill(null));
  for(let r=0;r<5;r++) for(let c=0;c<SIZE;c++) if((r+c)%2===1)b[r][c]={side:"black",king:false};
  for(let r=7;r<12;r++) for(let c=0;c<SIZE;c++) if((r+c)%2===1)b[r][c]={side:"red",king:false};
  return b;
}
function capturePaths(board:Board,r:number,c:number,piece:Piece,used=new Set<string>()):Move[][] {
  const results:Move[][]=[];
  for(const [dr,dc] of directions){
    if(!piece.king){
      const er=r+dr, ec=c+dc, lr=r+2*dr, lc=c+2*dc;
      if(!inside(lr,lc)||board[lr][lc]||used.has(lr+","+lc)||!inside(er,ec))continue;
      const enemy=board[er][ec], key=er+","+ec;
      if(!enemy||enemy.side===piece.side||used.has(key))continue;
      const next=clone(board); next[r][c]=null; next[er][ec]=null;
      next[lr][lc]={side:piece.side,king:piece.king};
      const tail=capturePaths(next,lr,lc,next[lr][lc]!,new Set([...used,key]));
      const step:Move={from:[r,c],to:[lr,lc],captured:[[er,ec]]};
      if(tail.length) for(const path of tail)results.push([step,...path]); else results.push([step]);
    } else {
      let nr=r+dr,nc=c+dc;
      while(inside(nr,nc)&&!board[nr][nc]&&!used.has(nr+","+nc)){nr+=dr;nc+=dc;}
      if(!inside(nr,nc))continue;
      const enemy=board[nr][nc], key=nr+","+nc;
      if(!enemy||enemy.side===piece.side||used.has(key))continue;
      const er=nr,ec=nc; nr+=dr;nc+=dc;
      while(inside(nr,nc)&&!board[nr][nc]&&!used.has(nr+","+nc)){
        const next=clone(board);next[r][c]=null;next[er][ec]=null;next[nr][nc]={...piece};
        const tail=capturePaths(next,nr,nc,next[nr][nc]!,new Set([...used,key]));
        const step:Move={from:[r,c],to:[nr,nc],captured:[[er,ec]]};
        if(tail.length)for(const path of tail)results.push([step,...path]);else results.push([step]);
        nr+=dr;nc+=dc;
      }
    }
  }
  return results;
}
export function legalMoves(board:Board,side:Side,onlyFrom?:[number,number],continuing=false,usedSquares:[number,number][]=[],allowIgnoringCapture=false):Move[] {
  const allPieces:[number,number,Piece][]=[];
  for(let r=0;r<SIZE;r++)for(let c=0;c<SIZE;c++){const p=board[r][c];if(p?.side===side)allPieces.push([r,c,p]);}
  const selectedPieces=onlyFrom?allPieces.filter(([r,c])=>r===onlyFrom[0]&&c===onlyFrom[1]):allPieces;
  const captureSource=continuing?selectedPieces:allPieces;
  const used=new Set(usedSquares.map(([r,c])=>r+","+c));
  const paths=captureSource.flatMap(([r,c,p])=>capturePaths(board,r,c,p,new Set(used)).map(path=>({path,from:[r,c] as [number,number]})));
  const bestCaptures = paths.length ? (() => {
    const max=Math.max(...paths.map(x=>x.path.length));
    return paths.filter(x=>x.path.length===max).filter(x=>!onlyFrom||(x.from[0]===onlyFrom[0]&&x.from[1]===onlyFrom[1])).map(x=>x.path[0]);
  })() : [];
  if(paths.length && !allowIgnoringCapture)return bestCaptures;
  if(continuing)return [];
  const moves:Move[]=[];
  for(const [r,c,p] of selectedPieces){
    for(const [dr,dc] of directions){
      if(!p.king){
        if((side==="red"&&dr!==-1)||(side==="black"&&dr!==1))continue;
        const nr=r+dr,nc=c+dc;if(inside(nr,nc)&&!board[nr][nc])moves.push({from:[r,c],to:[nr,nc],captured:[]});
      }else{
        let nr=r+dr,nc=c+dc;while(inside(nr,nc)&&!board[nr][nc]){moves.push({from:[r,c],to:[nr,nc],captured:[]});nr+=dr;nc+=dc;}
      }
    }
  }
  return allowIgnoringCapture && bestCaptures.length ? [...bestCaptures,...moves] : moves;
}
export function applyMove(board:Board,move:Move,completeTurn=true):Board {
  const next=clone(board),[fr,fc]=move.from,[tr,tc]=move.to,piece=next[fr][fc];
  if(!piece)return next;
  next[fr][fc]=null;for(const [r,c] of move.captured)next[r][c]=null;
  const crowned=completeTurn&&((piece.side==="red"&&tr===0)||(piece.side==="black"&&tr===11));
  next[tr][tc]={...piece,king:piece.king||crowned};return next;
}
export function countPieces(board:Board){return {red:board.flat().filter(p=>p?.side==="red").length,black:board.flat().filter(p=>p?.side==="black").length};}

/** Returns every piece belonging to side that currently has at least one capture. */
export function piecesWithAvailableCapture(board:Board,side:Side):[number,number][] {
  const found:[number,number][]=[];
  for(let r=0;r<SIZE;r++)for(let c=0;c<SIZE;c++){
    const piece=board[r][c];
    if(piece?.side===side && capturePaths(board,r,c,piece).length>0) found.push([r,c]);
  }
  return found;
}
