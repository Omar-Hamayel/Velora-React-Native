import {describe,expect,it,vi} from 'vitest';
const state=vi.hoisted(()=>({token:'account-a'}));
vi.mock('../src/api/authApi',()=>({getAuthToken:()=>state.token,apiRequest:vi.fn(),apiBaseUrl:()=>'',ApiError:class extends Error{constructor(message:string,public status:number){super(message);}}}));
import {apiRequest,ApiError} from '../src/api/authApi';
import {getRecommendationsV3,getPlanV3} from '../src/api/v3Api';
import {todayRows,exerciseWeek} from '../src/v3/plan';

describe('REC-12G generation reads and Today rows',()=>{
 it('reads an in-flight plan once after 409 without forcing a second generation',async()=>{
  state.token='a';vi.useFakeTimers();const api=vi.mocked(apiRequest);api.mockReset();
  api.mockRejectedValueOnce(new ApiError('busy',409)).mockResolvedValueOnce({status:'generated'});
  try {const pending=getPlanV3(true);await vi.advanceTimersByTimeAsync(2000);expect(await pending).toEqual({status:'generated'});
   expect(api.mock.calls.map(x=>x[0])).toEqual(['/api/v3/plans?wait=false&refresh=true','/api/v3/plans?wait=false']);}
  finally {vi.useRealTimers();}
 });
 it('does not repeat failed generation reads indefinitely',async()=>{
  state.token='a';vi.useFakeTimers();const api=vi.mocked(apiRequest);api.mockReset();const busy=new ApiError('busy',409);api.mockRejectedValue(busy);
  try {const pending=getRecommendationsV3().catch(e=>e);await vi.advanceTimersByTimeAsync(125000);expect(await pending).toBe(busy);
   // REC18: bounded by the time one generation may take (was: one retry), and still never forces a generation
   expect(api.mock.calls.length).toBeLessThanOrEqual(62);expect(api.mock.calls.slice(1).every(x=>!String(x[0]).includes('refresh='))).toBe(true);}
  finally {vi.useRealTimers();}
 });
 it('does not retry a busy read under another account',async()=>{
  state.token='a';vi.useFakeTimers();const api=vi.mocked(apiRequest);api.mockReset();const busy=new ApiError('busy',409);api.mockRejectedValueOnce(busy);
  try {const pending=getPlanV3().catch(e=>e);await vi.advanceTimersByTimeAsync(1);state.token='b';await vi.advanceTimersByTimeAsync(2000);expect(await pending).toBe(busy);expect(api).toHaveBeenCalledTimes(1);}
  finally {vi.useRealTimers();}
 });
 it('does not retry authentication, validation or downstream failures',async()=>{
  const api=vi.mocked(apiRequest);
  for(const status of [401,422,500]) {api.mockReset();const failure=new ApiError('failure',status);api.mockRejectedValueOnce(failure);await expect(getPlanV3()).rejects.toBe(failure);expect(api).toHaveBeenCalledTimes(1);}
 });
 it('does not present postponed sessions as actionable Today activities and preserves weekly quantities',()=>{
  const plan={integrated:{daily_plan:{timeline:[{kind:'exercise',status:'postponed_today',title_en:'Walking'},{kind:'meal',title_en:'Lunch'}]}},
    release:{safety:{exercise_today:{allowed:false}}},exercise:{plans:[{week:[{day:'Monday',sessions:[{name_en:'Walking',duration_min:40,status:'postponed_today'}]}]}]}};
  const before=JSON.stringify(plan);expect(todayRows(plan,'en').map(x=>x.kind)).toEqual(['meal']);
  expect(exerciseWeek(plan,'en').sessions[0]).toMatchObject({minutes:40,status:'postponed_today'});
  expect(JSON.stringify(plan)).toBe(before);
 });
});
