import React from 'react';
import {Text, View} from 'react-native';
export const READ_ALONG_COPY={
 en:{show:'Show text',hide:'Hide text',chunk:'Following the spoken section; word timing is not available yet.',none:'Playing audio; word timing is unavailable.'},
 kn:{show:'ಪಠ್ಯ ತೋರಿಸಿ',hide:'ಪಠ್ಯ ಮರೆಮಾಡಿ',chunk:'ಮಾತನಾಡುತ್ತಿರುವ ಭಾಗವನ್ನು ತೋರಿಸಲಾಗುತ್ತಿದೆ. ಪದಗಳ ಸಮಯ ಇನ್ನೂ ಲಭ್ಯವಿಲ್ಲ.',none:'ಧ್ವನಿ ಕೇಳಿಸುತ್ತಿದೆ. ಪದಗಳ ಸಮಯ ಲಭ್ಯವಿಲ್ಲ.'},
 hi:{show:'पाठ दिखाएँ',hide:'पाठ छिपाएँ',chunk:'बोला जा रहा भाग दिखाया गया है। शब्दों का समय अभी उपलब्ध नहीं है।',none:'ऑडियो चल रहा है। शब्दों का समय उपलब्ध नहीं है।'},
 ur:{show:'متن دکھائیں',hide:'متن چھپائیں',chunk:'بولے جانے والا حصہ دکھایا گیا ہے۔ الفاظ کا وقت ابھی دستیاب نہیں۔',none:'آڈیو چل رہی ہے۔ الفاظ کا وقت دستیاب نہیں۔'},
 ml:{show:'വാചകം കാണിക്കുക',hide:'വാചകം മറയ്ക്കുക',chunk:'സംസാരിക്കുന്ന ഭാഗം കാണിക്കുന്നു. വാക്കുകളുടെ സമയം ഇപ്പോൾ ലഭ്യമല്ല.',none:'ഓഡിയോ കേൾക്കുന്നു. വാക്കുകളുടെ സമയം ലഭ്യമല്ല.'},
 ta:{show:'உரையைக் காட்டு',hide:'உரையை மறை',chunk:'பேசப்படும் பகுதி காட்டப்படுகிறது. சொற்களின் நேரம் இன்னும் கிடைக்கவில்லை.',none:'ஒலி இயங்குகிறது. சொற்களின் நேரம் கிடைக்கவில்லை.'},
 te:{show:'వచనం చూపించు',hide:'వచనం దాచు',chunk:'మాట్లాడుతున్న భాగం చూపబడుతోంది. పదాల సమయం ఇంకా అందుబాటులో లేదు.',none:'ఆడియో ప్లే అవుతోంది. పదాల సమయం అందుబాటులో లేదు.'}
};
export default function SpeechTranscript({progress,language='en',textScale=1}) {
  if(!progress?.text || !['speaking','loading'].includes(progress.status))return null;
  const {text,start=-1,end=-1,timing='none'}=progress;
  const hasRange=start>=0 && end>start && end<=text.length;
  const copy=READ_ALONG_COPY[language]||READ_ALONG_COPY.en;
  return <View style={{marginTop:12,padding:12,borderWidth:1,borderColor:'#CAD7E6',borderRadius:10,backgroundColor:'#FFFFFF'}}>
    {/* No live region: word updates must not interrupt a screen reader. */}
    <Text accessibilityLabel={text} style={{fontSize:16*textScale,lineHeight:26*textScale,color:'#102A43',writingDirection:language==='ur'?'rtl':'ltr',textAlign:language==='ur'?'right':'left'}}>
      {hasRange ? <>{text.slice(0,start)}<Text style={{backgroundColor:timing==='word'?'#FFE082':'#E6F0FF',fontWeight:'800',color:'#102A43'}}>{text.slice(start,end)}</Text>{text.slice(end)}</> : text}
    </Text>
    {progress.status==='speaking' && timing!=='word' ? <Text style={{fontSize:12*textScale,color:'#52657B',marginTop:6,writingDirection:language==='ur'?'rtl':'ltr'}}>{timing==='chunk'?copy.chunk:copy.none}</Text>:null}
  </View>;
}
