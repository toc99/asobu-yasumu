import {initializeApp,deleteApp} from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-app.js';
import {getAuth,initializeAuth,inMemoryPersistence,browserSessionPersistence,setPersistence,signInWithEmailAndPassword,signInWithCustomToken,signOut} from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-auth.js';
import {firebaseConfig} from './firebase-config.js';
import {runFamilySso} from './family-sso-flow.js?v=3.31.0';
const app=initializeApp(firebaseConfig),auth=getAuth(app);
await runFamilySso(document.getElementById('fos-root'),{
 appName:'あそぶ・やすむ（保護者）',pinKey:'asobu.fos.trusted-origin.v1',normalPath:'./parent.html',
 existing:async()=>{await auth.authStateReady();return !!auth.currentUser;},
 prove:async(email,password)=>{
  const secondary=initializeApp(firebaseConfig,'fos-proof');
  try{const a=initializeAuth(secondary,{persistence:inMemoryPersistence});const c=await signInWithEmailAndPassword(a,email,password);const token=await c.user.getIdToken(true);await signOut(a);return token;}finally{await deleteApp(secondary);}
 },
 login:async(token,uid)=>{await auth.authStateReady();if(auth.currentUser)throw Error('Already logged in');await setPersistence(auth,browserSessionPersistence);const c=await signInWithCustomToken(auth,token);if(c.user.uid!==uid){await signOut(auth);throw Error('UID mismatch');}}
});
