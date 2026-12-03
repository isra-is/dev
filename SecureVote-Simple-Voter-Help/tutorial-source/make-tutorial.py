from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
import subprocess,math
root=Path(__file__).resolve().parent.parent;out=root/'release/public/tutorial';out.mkdir(parents=True,exist_ok=True)
fontpath='/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf';boldpath='/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'
font=lambda size,b=False:ImageFont.truetype(boldpath if b else fontpath,size)
W,H=440,620
scenes={
 'register':('New Voter Registration',[('Full name','Sample Voter'),('Date of birth','01 / 01 / 2000'),('Voter ID','DEMO ONLY'),('Mobile number','Sample phone')],'Review registration'),
 'login':('Voter Login',[('Email or mobile number','Sample account'),('Password','••••••••••••')],'Voter Login'),
 'otp':('Verify it’s you',[('Six-digit verification code','••••••')],'Verify and Continue'),
 'face':('Verify your face',[],'Start face check'),
 'candidates':('Choose your candidate',[('Candidate A','Sample candidate'),('Candidate B','Sample candidate')],'Review selection'),
 'review':('Review your choice',[('Your selected candidate','Candidate A'),('Confirm your choice','I have reviewed my selection')],'Final check & cast vote'),
 'receipt':('Your vote was recorded',[('Secure vote receipt','Sample receipt'),('Your choice stays private','Keep your receipt')],'Verify secure vote receipt')}
for index,(key,(title,fields,action)) in enumerate(scenes.items()):
 target=out/(key+'.mp4');proc=subprocess.Popen(['ffmpeg','-hide_banner','-loglevel','error','-y','-f','rawvideo','-pix_fmt','rgb24','-s',f'{W}x{H}','-r','12','-i','-','-an','-c:v','libx264','-preset','fast','-crf','23','-pix_fmt','yuv420p','-movflags','+faststart',str(target)],stdin=subprocess.PIPE)
 for frame in range(96):
  t=frame/12;im=Image.new('RGB',(W,H),'#f4f8fe');d=ImageDraw.Draw(im)
  d.rounded_rectangle((18,18,422,602),radius=24,fill='white',outline='#cedbea',width=2)
  d.rounded_rectangle((38,39,69,70),radius=8,fill='#1769e8');d.text((46,43),'✓',font=font(20,True),fill='white');d.text((78,43),'SecureVote',font=font(20,True),fill='#102a43')
  d.text((40,87),'ILLUSTRATED DEMO • SAMPLE DATA',font=font(12,True),fill='#52657b')
  # This is an illustration of the real controls, not a recording of a real ballot.
  words=title.split();lines=['']
  for word in words:
   trial=(lines[-1]+' '+word).strip()
   if d.textlength(trial,font=font(23,True))>352:lines.append(word)
   else:lines[-1]=trial
  y=123
  for line in lines:d.text((40,y),line,font=font(23,True),fill='#102a43');y+=31
  boxes=[];y=max(186,y+16)
  if key=='face':
   d.ellipse((109,194,331,416),fill='#edf4ff',outline='#1769e8',width=4)
   d.ellipse((189,233,251,300),fill='#92b2d4');d.rounded_rectangle((156,310,284,387),radius=40,fill='#92b2d4')
   d.text((126,434),'Face the camera',font=font(18,True),fill='#102a43');boxes=[(109,194,331,416)]
  else:
   for n,(label,value) in enumerate(fields):
    d.text((43,y),label,font=font(14,True),fill='#102a43');b=(40,y+26,400,y+76);boxes.append(b)
    active=min(len(fields)-1,int(t/1.6))==n and t<6
    d.rounded_rectangle(b,radius=10,fill='#f8fbff',outline='#cbd9e8',width=2)
    if active:d.rounded_rectangle((b[0]-3,b[1]-3,b[2]+3,b[3]+3),radius=12,outline='#aa5700',width=3)
    if key=='candidates':
     d.ellipse((52,y+40,73,y+61),outline='#1769e8',width=2)
     if n==0 and t>3:d.ellipse((57,y+45,68,y+56),fill='#1769e8')
     d.text((86,y+41),value,font=font(16),fill='#52657b')
    elif key=='review' and n==1:
     d.rectangle((52,y+41,72,y+61),outline='#1769e8',width=2)
     if t>4:d.text((53,y+35),'✓',font=font(23,True),fill='#1769e8')
     d.text((82,y+44),'Confirm after checking',font=font(15),fill='#52657b')
    else:d.text((53,y+41),value if t>n*1.2 else '',font=font(16),fill='#52657b')
    y+=89
  actionbox=(40,520,400,566);d.rounded_rectangle(actionbox,radius=12,fill='#1769e8')
  af=font(16,True);ax=220-d.textlength(action,font=af)/2;d.text((ax,535),action,font=af,fill='white')
  # A moving pointer and expanding tap ring show the target without relying on reading.
  if t>1:
   b=boxes[min(len(boxes)-1,int(t/1.6))] if t<6 else actionbox
   px=b[2]-40;py=(b[1]+b[3])/2
   rad=13+int((t%1)*9);d.ellipse((px-rad,py-rad,px+rad,py+rad),outline='#d08a00',width=3)
   d.polygon([(px,py),(px+9,py+29),(px+14,py+19),(px+27,py+20)],fill='#102a43',outline='white')
  d.text((63,581),'Practice only • No real vote is submitted',font=font(12),fill='#52657b')
  proc.stdin.write(im.tobytes())
 proc.stdin.close();assert proc.wait()==0
 if key in ['login','candidates']:im.save(root/(key+'-tutorial-preview.png'))
 print(key,target.stat().st_size)
