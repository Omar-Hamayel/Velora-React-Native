import {describe,expect,it,vi} from 'vitest';
const state=vi.hoisted(()=>({token:'account-a'}));
vi.mock('../src/api/authApi',()=>({getAuthToken:()=>state.token,apiRequest:vi.fn(),apiBaseUrl:()=>'',ApiError:class extends Error{}}));
import {evaluationInput,sampleReadings} from '../src/v3/evaluationInput';
import {currentEvaluation,setEvaluation,clearEvaluation,type EvaluationResult} from '../src/api/evaluationSession';
import {getRecommendationsV3,sendRecommendationFeedback} from '../src/api/v3Api';
import {todayRows,exerciseWeek} from '../src/v3/plan';

describe('REC-12G authorized transient input',()=>{
 it('does not present postponed sessions as actionable Today activities and preserves weekly quantities',()=>{
  const plan={integrated:{daily_plan:{timeline:[{kind:'exercise',status:'postponed_today',title_en:'Walking'},{kind:'meal',title_en:'Lunch'}]}},
    release:{safety:{exercise_today:{allowed:false}}},exercise:{plans:[{week:[{day:'Monday',sessions:[{name_en:'Walking',duration_min:40,status:'postponed_today'}]}]}]}};
  const before=JSON.stringify(plan);expect(todayRows(plan,'en').map(x=>x.kind)).toEqual(['meal']);
  expect(exerciseWeek(plan,'en').sessions[0]).toMatchObject({minutes:40,status:'postponed_today'});
  expect(JSON.stringify(plan)).toBe(before);
 });
 it('uses explicit units, omits unavailable readings and does not mutate sample values',()=>{
  const now=new Date('2026-12-14T12:00:00Z'),values={...sampleReadings,ldl:''};const before=JSON.stringify(values);
  const x=evaluationInput(values,['type_2_diabetes'],true,false,false,'rain','ar',now);
  expect(x.test_input).toBe(true);expect(x.user_context.measurements.some(m=>m.name==='ldl')).toBe(false);
  expect(x.user_context.measurements.find(m=>m.name==='fasting_glucose')?.unit).toBe('mg/dL');
  expect(x.user_context.medical_profile.medical_clearance).toBe('unknown');expect(JSON.stringify(values)).toBe(before);
 });
 it('keeps evaluation in memory, refuses clinical output and isolates accounts',async()=>{
  state.token='account-a';const response={transient:true,clinical_use:false,persistence:'none',app_recommendations:{categories:{}},app_plan:{},rule_trace:{}} as EvaluationResult;
  setEvaluation(response);expect(await getRecommendationsV3()).toBe(response.app_recommendations);
  await expect(sendRecommendationFeedback('not-persisted','completed')).rejects.toThrow();
  state.token='account-b';expect(currentEvaluation()).toBeNull();state.token='account-a';clearEvaluation();expect(currentEvaluation()).toBeNull();
  expect(()=>setEvaluation({...response,clinical_use:true} as unknown as EvaluationResult)).toThrow();
 });
});
