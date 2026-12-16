// CODE128 symbol widths in modules, indexed by symbol number.
const widths="212222 222122 222221 121223 121322 131222 122213 122312 132212 221213 221312 231212 112232 122132 122231 113222 123122 123221 223211 221132 221231 213212 223112 312131 311222 321122 321221 312212 322112 322211 212123 212321 232121 111323 131123 131321 112313 132113 132311 211313 231113 231311 112133 112331 132131 113123 113321 133121 313121 211331 231131 213113 213311 213131 311123 311321 331121 312113 312311 332111 314111 221411 431111 111224 111422 121124 121421 141122 141221 112214 112412 122114 122411 142112 142211 241211 221114 413111 241112 134111 111242 121142 121241 114212 124112 124211 411212 421112 421211 212141 214121 412121 111143 111341 131141 114113 114311 411113 411311 113141 114131 311141 411131 211412 211214 211232 2331112".split(" ").map(x=>Array.from(x,Number))
function symbol(r,i){
 let sum=0
 for(let j=0;j<6;j++)sum+=r[i+j]
 if(sum<13)return -1
 let best=1.75,id=-1
 for(let k=0;k<106;k++){
  let error=0
  for(let j=0;j<6;j++){
   const d=11*r[i+j]/sum-widths[k][j]
   if(Math.abs(d)>.86){error=9;break}
   error+=d*d
  }
  if(error<best){best=error;id=k}
 }
 return id
}
function unpack(a){
 let check=a[0]
 for(let i=1;i<a.length-1;i++)check+=i*a[i]
 if(a.length<3||check%103!==a.at(-1))return ""
 let mode=a[0]-103,out=""
 for(const v of a.slice(1,-1)){
  if(mode===2&&v<100)out+=String(v).padStart(2,"0")
  else if(v<96)out+=String.fromCharCode(v+(mode===0&&v>=64?-64:32))
  else if(v===99)mode=2
  else if(v===100&&mode!==1)mode=1
  else if(v===101&&mode!==0)mode=0
  else return ""
 }
 return /^[ -~]{1,100}$/.test(out)?out.trim():""
}
function read(r){
 for(let i=1;i+24<r.length;i+=2){
  if(r[i-1]<r[i])continue
  const start=symbol(r,i)
  if(start<103)continue
  const a=[start]
  for(let j=i+6;j+6<r.length&&a.length<105;j+=6){
   if(a.length>=3&&r[j+7]>=r[j+6]){
    const unit=r.slice(j,j+7).reduce((s,x)=>s+x,0)/13
    if(widths[106].every((v,k)=>Math.abs(v-r[j+k]/unit)<.9)){
     const code=unpack(a)
     if(code)return code
    }
   }
   const v=symbol(r,j)
   if(v<0||v>102)break
   a.push(v)
  }
 }
 return ""
}
export function line(gray){
 let min=255,max=0
 for(const v of gray){min=Math.min(min,v);max=Math.max(max,v)}
 if(max-min<42)return ""
 for(const factor of [.5,.36,.63]){
  const threshold=min+(max-min)*factor,r=[0]
  for(const v of gray){
   if((v<threshold)!==Boolean(r.length%2===0))r.push(0)
   r[r.length-1]++
  }
  if(r.length%2===0)r.push(0)
  const code=read(r)||read(r.reverse())
  if(code)return code
 }
 return ""
}
export function frame(video,canvas){
 const w=video.videoWidth,h=video.videoHeight
 if(!w||!h)return ""
 const width=Math.min(1920,w)
 if(canvas.width!==width){canvas.width=width;canvas.height=7}
 const ctx=canvas.getContext("2d",{willReadFrequently:true})
 const gray=new Uint8Array(width)
 for(const offset of [0,-.025,.025,-.05,.05,-.08,.08]){
  ctx.drawImage(video,0,Math.round(h*(.5+offset)),w,2,0,0,width,1)
  const data=ctx.getImageData(0,0,width,1).data
  for(let x=0;x<width;x++)gray[x]=(data[x*4]+2*data[x*4+1]+data[x*4+2])/4
  const code=line(gray)
  if(code)return code
 }
 return ""
}
