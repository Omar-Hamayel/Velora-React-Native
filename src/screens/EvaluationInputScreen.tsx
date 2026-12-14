import React, { useState } from "react";
import { ScrollView, Switch, TextInput, View } from "react-native";
import { useTranslation } from "react-i18next";
import { Text } from "../components/LocalizedText";
import LocalizedView from "../components/LocalizedView";
import { apiRequest } from "../api/authApi";
import { setEvaluation, type EvaluationResult } from "../api/evaluationSession";
import { evaluationConditions, evaluationInput, sampleReadings } from "../v3/evaluationInput";
import { measurementName, presentationLabel } from "../localization/presentation";
import { translate } from "../localization/core";
import { Button, Card, Header, s } from "../v3/ui";

export default function EvaluationInputScreen({onBack}:{onBack:()=>void}) {
  const {i18n}=useTranslation();const ar=i18n.language==='ar';const lang=ar?'ar':'en';
  const [values,setValues]=useState({...sampleReadings});const [conditions,setConditions]=useState<string[]>([...evaluationConditions]);
  const [insulin,setInsulin]=useState(false),[wheat,setWheat]=useState(false),[clearance,setClearance]=useState(true);
  const [weather,setWeather]=useState<'clear'|'rain'>('clear');const [busy,setBusy]=useState(false),[error,setError]=useState('');
  const [advanced,setAdvanced]=useState(false),[extra,setExtra]=useState('');
  const units:Record<string,string>={height:'cm',weight:'kg',systolic_bp:'mmHg',diastolic_bp:'mmHg',fasting_glucose:'mg/dL',premeal_glucose:'mg/dL',hba1c:'%',ldl:'mg/dL',hdl:'mg/dL',total_cholesterol:'mg/dL',triglycerides:'mg/dL',daily_steps:'steps/day',sleep_duration:'h/night'};
  const toggle=(label:string,value:boolean,onValueChange:(v:boolean)=>void)=><View style={{flexDirection:'row',alignItems:'center',gap:10}}>
    <Text style={[s.text,{flex:1}]}>{label}</Text><Switch value={value} onValueChange={onValueChange}/></View>;
  const run=async()=>{setBusy(true);setError('');try{
    const body:Record<string,any>=evaluationInput(values,conditions,insulin,wheat,clearance,weather,lang);
    if(extra.trim()){
      const overrides=JSON.parse(extra);if(!overrides||Array.isArray(overrides)||typeof overrides!=='object'||Object.keys(overrides).some(k=>!['user_context','questionnaires'].includes(k)))throw Error('Invalid test input');
      if(overrides.user_context){
        const context={...body.user_context};for(const [key,value] of Object.entries(overrides.user_context))
          context[key]=value&&typeof value==='object'&&!Array.isArray(value)?{...context[key],...value}:value;
        body.user_context=context;
      }
      if(overrides.questionnaires)body.questionnaires=overrides.questionnaires;
    }
    const result=await apiRequest<EvaluationResult>('/api/v3/evaluation',{method:'POST',body:JSON.stringify(body)});
    setEvaluation(result);onBack();
  }catch{setError(ar?'تعذّر التقييم. تحقّق من القيم والوحدات واتصال الخدمة ثم حاول مجددًا.':'Evaluation failed. Check the values, units and service connection, then retry.');}finally{setBusy(false);}};
  return <LocalizedView style={s.screen}><Header title={ar?'تقييم مدخلات اختبار':'Evaluate test inputs'} onBack={onBack}/>
    <ScrollView contentContainerStyle={s.body}>
      <Card><Text style={s.text}>{ar?'القيم أدناه مثال افتراضي لشخص بالغ ذكر. يمكنك تعديلها للاختبار فقط. لا تُقرأ سجلاتك الصحية ولا تُحفظ هذه المدخلات أو النتائج في ملفك؛ وليست للاعتماد في القرارات الصحية.':'The values below are a fictional adult male example. Edit them for evaluation only. Your health records are not read or changed, and results are not saved to your profile or intended for health decisions.'}</Text></Card>
      <Card>{evaluationConditions.map(c=><View key={c}>{toggle(translate(`experience.conditions.${c}`),conditions.includes(c),on=>setConditions(prev=>on?[...prev,c]:prev.filter(x=>x!==c)))}</View>)}</Card>
      <Card>{Object.entries(values).map(([name,value])=><View key={name} style={{gap:5}}>
        <Text style={s.label}>{name==='age'?(ar?'العمر (سنة)':'Age (years)'):name==='temperature_c'?(ar?'الحرارة (درجة مئوية)':'Temperature (°C)'):`${measurementName(name,lang)} (${presentationLabel('unit',units[name],lang)})`}</Text>
        <TextInput testID={`evaluation-input-${name}`} value={value} keyboardType='decimal-pad' onChangeText={text=>setValues(prev=>({...prev,[name]:text}))}
          accessibilityLabel={name} style={{borderWidth:1,borderColor:'#CCD8D7',borderRadius:10,padding:12,textAlign:ar?'right':'left',backgroundColor:'white'}}/>
      </View>)}</Card>
      <Card>{toggle(ar?'إنسولين في حالة الاختبار':'Insulin in this test case',insulin,setInsulin)}
        {toggle(ar?'حساسية القمح في حالة الاختبار':'Wheat allergy in this test case',wheat,setWheat)}
        {toggle(ar?'إذن طبي مسجّل في حالة الاختبار':'Medical clearance recorded in this test case',clearance,setClearance)}
        {toggle(ar?'طقس ممطر في حالة الاختبار':'Rain in this test case',weather==='rain',on=>setWeather(on?'rain':'clear'))}</Card>
      <Button kind='ghost' label={ar?'مدخلات اختبار إضافية (للفريق)':'Additional test inputs (project team)'} onPress={()=>setAdvanced(!advanced)}/>
      {advanced&&<Card><Text style={s.text}>{ar?'للحالات الإضافية مثل المضاعفات، أصناف الأدوية، القراءات القديمة ودرجات الاستبيانات. يقبل حقلَي user_context وquestionnaires فقط؛ ولا يغيّر أي سجل محفوظ.':'For complications, medication classes, stale readings and questionnaire scores. Only user_context and questionnaires are accepted; no saved records change.'}</Text>
        <TextInput testID='evaluation-advanced-input' multiline value={extra} onChangeText={setExtra} placeholder='{"questionnaires":{"mscoff_yes":2,"paid5_total":12}}'
          style={{minHeight:140,borderWidth:1,borderColor:'#CCD8D7',borderRadius:10,padding:12,textAlign:'left',writingDirection:'ltr'}}/></Card>}
      {!!error&&<Text style={s.text} testID='evaluation-error'>{error}</Text>}
      <View testID='evaluation-run'><Button busy={busy} label={ar?'تقييم وعرض النتائج في الرئيسية':'Evaluate and show on Home'} onPress={()=>void run()}/></View>
    </ScrollView></LocalizedView>;
}
