// UI navigation permission. Device-wide browsing requires separate OS controls.
export function canOpenOfficialPokedex({isParent,authenticated,confirmed,online,enabled}={}){
 return authenticated===true&&(isParent===true||(confirmed===true&&online===true&&enabled===true));
}
