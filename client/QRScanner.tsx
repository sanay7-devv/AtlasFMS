import { useRef,useState,useEffect,type ChangeEvent } from 'react';
import jsQR from 'jsqr';

export function QRScanner({onCode,disabled=false,kind='coupon'}:{onCode:(text:string)=>void;disabled?:boolean;kind?:'coupon'|'pass'}){
  const [active,setActive]=useState(false),[error,setError]=useState('');
  const video=useRef<HTMLVideoElement>(null);
  const stream=useRef<MediaStream|null>(null);
  const epoch=useRef(0),frame=useRef(0);
  const callback=useRef(onCode);callback.current=onCode;
  function release(){
    epoch.current++;cancelAnimationFrame(frame.current);
    stream.current?.getTracks().forEach(track=>track.stop());
    stream.current=null;
    if(video.current)video.current.srcObject=null;
  }
  function stop(){release();setActive(false);}
  useEffect(()=>()=>release(),[]);
  function decoded(code:string){stop();setError('');callback.current(code);}
  async function start(){
    stop();setError('');
    if(!navigator.mediaDevices?.getUserMedia){setError('Camera requires HTTPS or localhost. Use image or manual entry.');return;}
    const attempt=++epoch.current;
    setActive(true);
    try{
      const media=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'},width:{ideal:640},height:{ideal:480}},audio:false});
      if(epoch.current!==attempt){media.getTracks().forEach(track=>track.stop());return;}
      stream.current=media;
      const player=video.current;
      if(!player){stop();return;}
      player.srcObject=media;await player.play();
      const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d',{willReadFrequently:true});
      if(!ctx)throw new Error('Canvas unavailable');
      let last=0;
      const tick=(time:number)=>{
        if(epoch.current!==attempt)return;
        if(time-last>120&&player.readyState>=2&&player.videoWidth){
          last=time;
          const width=Math.min(player.videoWidth,640),height=Math.round(player.videoHeight*width/player.videoWidth);
          canvas.width=width;canvas.height=height;
          ctx.drawImage(player,0,0,width,height);
          const pixels=ctx.getImageData(0,0,width,height);
          const qr=jsQR(pixels.data,width,height,{inversionAttempts:'dontInvert'});
          if(qr){decoded(qr.data);return;}
        }
        frame.current=requestAnimationFrame(tick);
      };
      frame.current=requestAnimationFrame(tick);
    }catch{
      if(epoch.current!==attempt)return;
      stop();setError('Camera unavailable or permission denied. Use image or manual entry.');
    }
  }
  async function fromImage(e:ChangeEvent<HTMLInputElement>){
    const file=e.target.files?.[0];e.target.value='';
    if(!file)return;
    stop();setError('');
    if(file.size>8*1024*1024){setError('Choose an image smaller than 8 MB.');return;}
    const attempt=epoch.current;
    let bitmap:ImageBitmap|undefined;
    try{
      bitmap=await createImageBitmap(file);
      if(epoch.current!==attempt)return;
      const scale=Math.min(1,1600/Math.max(bitmap.width,bitmap.height));
      const canvas=document.createElement('canvas');
      canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));
      const ctx=canvas.getContext('2d');if(!ctx)throw new Error('Canvas unavailable');
      ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
      const pixels=ctx.getImageData(0,0,canvas.width,canvas.height);
      const qr=jsQR(pixels.data,canvas.width,canvas.height);
      if(!qr)throw new Error('No QR');
      if(epoch.current===attempt)decoded(qr.data);
    }catch{if(epoch.current===attempt)setError('No readable QR found. Try a clear image or manual code.');}
    finally{bitmap?.close();}
  }
  useEffect(()=>{if(disabled){release();setActive(false);}},[disabled]);
  return <div className="scan-box">
    <div className="camera-view">
      <video ref={video} autoPlay playsInline muted hidden={!active} aria-label="Live camera preview"/>
      {!active&&<p>{kind==='pass'?'Scan an entry pass':'Scan a QR coupon'}</p>}
    </div>
    <div className="wallet-actions">
      {active?<button type="button" className="secondary" onClick={stop}>Stop camera</button>:<button type="button" className="primary" disabled={disabled} onClick={()=>void start()}>Start camera</button>}
      <label className="image-upload secondary">Scan QR image<input type="file" aria-label="Scan QR image" accept="image/*" disabled={disabled} onChange={e=>void fromImage(e)}/></label>
    </div>
    {error&&<p className="error" role="alert">{error}</p>}
    <p className="fine">Camera and image decoding happen on this device. The server must verify every code.</p>
  </div>;
}
