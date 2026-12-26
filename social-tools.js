let socialFilter={mode:'all',category:'',author_id:'',offset:0},socialActor=null,socialDraftTimer=null;
async function socialRpc(action,data={}){const {data:result,error}=await db.rpc('hochu_social_v27',{p_action:action,p_data:data});if(error)throw error;return result}
function socialMutate(event,action,values,after){return workspaceAction(event,async(actor,form)=>{const result=await socialRpc(action,gimmiCore.once(form,values(new FormData(form))));/* п. 525: с номером отправки */if(user?.id===actor&&form.isConnected)await after?.(result)})}
function socialDo(button,action,data,after){if(!requireAuth())return;return workspaceBusy(button,async actor=>{const result=await socialRpc(action,data);if(user?.id===actor&&button.isConnected)await after?.(result)})}
/* ГИММИ 164.3 (аудит, п. 088): экраны раздела лежат в social-screens-v164.js и загружаются при первом открытии.
   После загрузки объявления из того файла заменяют эти заглушки. */
const socialLazyV164=(name,args)=>gimmiCore.lazy('social-screens-v164.js',()=>window.socialScreensV164).then(()=>window[name](...args)).catch(e=>{gimmiCore.report('social-lazy','social-tools',e);toast(e.message)});
function loadSocialFeed(...a){return socialLazyV164('loadSocialFeedImplV164',a)}
function openSocialProfile(...a){return socialLazyV164('openSocialProfile',a)}
function openSocialSettings(...a){return socialLazyV164('openSocialSettings',a)}
function openCommunities(...a){return socialLazyV164('openCommunities',a)}
function openSocialDiscussion(...a){return socialLazyV164('openSocialDiscussion',a)}
function openSocialModeration(...a){return socialLazyV164('openSocialModeration',a)}
