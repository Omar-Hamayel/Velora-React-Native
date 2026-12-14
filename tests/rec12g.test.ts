import {describe,expect,it,vi} from 'vitest';
const state=vi.hoisted(()=>({token:'account-a'}));
vi.mock('../src/api/authApi',()=>({getAuthToken:()=>state.token,apiRequest:vi.fn(),apiBaseUrl:()=>'',ApiError:class extends Error{constructor(message:string,public status:number){super(message);}}}));
import {apiRequest,ApiError} from '../src/api/authApi';
import {evaluationInput,sampleReadings} from '../src/v3/evaluationInput';
import {currentEvaluation,setEvaluation,clearEvaluation,type EvaluationResult} from '../src/api/evaluationSession';
import {getRecommendationsV3,getPlanV3,sendRecommendationFeedback} from '../src/api/v3Api';
import {todayRows,exerciseWeek} from '../src/v3/plan';

describe('REC-12G authorized transient input',()=>{
 it('reads an in-flight plan once after 409 without forcing a second generation',async()=>{
  clearEvaluation();state.token='a';vi.useFakeTimers();const api=vi.mocked(apiRequest);api.mockReset();
  api.mockRejectedValueOnce(new ApiError('busy',409)).mockResolvedValueOnce({status:'generated'});
  try {const pending=getPlanV3(true);await vi.advanceTimersByTimeAsync(2000);expect(await pending).toEqual({status:'generated'});
   expect(api.mock.calls.map(x=>x[0])).toEqual(['/api/v3/plans?refresh=true','/api/v3/plans']);}
  finally {vi.useRealTimers();}
 });
 it('does not repeat failed generation reads indefinitely',async()=>{
  clearEvaluation();state.token='a';vi.useFakeTimers();const api=vi.mocked(apiRequest);api.mockReset();const busy=new ApiError('busy',409);api.mockRejectedValue(busy);
  try {const pending=getRecommendationsV3().catch(e=>e);await vi.advanceTimersByTimeAsync(2000);expect(await pending).toBe(busy);expect(api).toHaveBeenCalledTimes(2);}
  finally {vi.useRealTimers();}
 });
 it('does not retry a busy read under another account',async()=>{
  clearEvaluation();state.token='a';vi.useFakeTimers();const api=vi.mocked(apiRequest);api.mockReset();const busy=new ApiError('busy',409);api.mockRejectedValueOnce(busy);
  try {const pending=getPlanV3().catch(e=>e);await vi.advanceTimersByTimeAsync(1);state.token='b';await vi.advanceTimersByTimeAsync(2000);expect(await pending).toBe(busy);expect(api).toHaveBeenCalledTimes(1);}
  finally {vi.useRealTimers();}
 });
 it('does not retry authentication, validation or downstream failures',async()=>{
  clearEvaluation();const api=vi.mocked(apiRequest);
  for(const status of [401,422,500]) {api.mockReset();const failure=new ApiError('failure',status);api.mockRejectedValueOnce(failure);await expect(getPlanV3()).rejects.toBe(failure);expect(api).toHaveBeenCalledTimes(1);}
 });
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
