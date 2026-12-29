// Only injected in local Miniflare. Never serialize SQL text, keys or values.
function meter(sql){
 const cursors=[];
 return {
  exec(statement,...args){
    const cursor=sql.exec(statement,...args);
    const table=statement.match(/(?:INTO|FROM|UPDATE) (\w+)/i)?.[1]??"schema";
    const bucket=table==="limits"&&statement.startsWith("INSERT INTO")?"rate":table;
    cursors.push([bucket,cursor]);
    return cursor;
  },
  collect(){
    const counts={};
    for(const [table,c] of cursors.splice(0)){
      const x=counts[table]??=[0,0,0];
      x[0]++;x[1]+=c.rowsRead;x[2]+=c.rowsWritten;
    }
    return counts;
  }
 };
}
export function instrument(src){
 return meter.toString()+"\n"+src.replaceAll("this.sql = ctx.storage.sql;","this.sql = meter(ctx.storage.sql);")
  .replace("  handle(op,",`  handle(...args){const result=this.dispatch(...args);return {...result,totals:{directory:this.sql.collect()}};}
  dispatch(op,`)
  .replace("  async play(room,",`  async play(...args){const out=await this.perform(...args);return {...out,totals:{match:this.sql.collect()}};}
  async perform(room,`)
  .replace("return response(out);","return response({...out,totals:{...result.totals,...out.totals}});")
  .replace("return response({ left: true });","return response({ left: true,totals:result.totals });");
}
