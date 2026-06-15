import { firebaseConfig } from "./firebase-config.js";
import { initializeApp } from "https://cdn.jsdelivr.net/npm/firebase@10.7.1/firebase-app-compat.js";
import {
  getAuth,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
  updateProfile,
  sendPasswordResetEmail,
  verifyPasswordResetCode,
  confirmPasswordReset
} from "https://cdn.jsdelivr.net/npm/firebase@10.7.1/firebase-auth-compat.js";
import {
  getFirestore,
  doc,
  setDoc,
  getDoc,
  getDocFromCache,
  getDocFromServer,
  collection,
  addDoc,
  onSnapshot,
  updateDoc,
  serverTimestamp,
  query,
  where,
  orderBy,
  limit,
  getDocs,
  enableIndexedDbPersistence,
  enableMultiTabIndexedDbPersistence
} from "https://cdn.jsdelivr.net/npm/firebase@10.7.1/firebase-firestore-compat.js";

let firebaseInitTimeout;
let firebaseRetryCount = 0;
const MAX_RETRIES = 3;

function updateLoadingText(text) {
  const loadingText = document.getElementById('loading-text');
  if (loadingText) {
    loadingText.textContent = text;
  }
}

function showErrorScreen() {
  const loadingOverlay = document.getElementById('loading-overlay');
  const errorScreen = document.getElementById('error-screen');
  
  if (loadingOverlay) loadingOverlay.style.display = 'none';
  if (errorScreen) errorScreen.style.display = 'block';
}

function showCriticalErrorScreen() {
  const loadingOverlay = document.getElementById('loading-overlay');
  const errorScreen = document.getElementById('error-screen');
  const criticalErrorScreen = document.getElementById('critical-error-screen');
  
  if (loadingOverlay) loadingOverlay.style.display = 'none';
  if (errorScreen) errorScreen.style.display = 'none';
  if (criticalErrorScreen) criticalErrorScreen.style.display = 'block';
}

function hideErrorScreens() {
  const errorScreen = document.getElementById('error-screen');
  const criticalErrorScreen = document.getElementById('critical-error-screen');
  
  if (errorScreen) errorScreen.style.display = 'none';
  if (criticalErrorScreen) criticalErrorScreen.style.display = 'none';
}

async function retryConnection() {
  const retryStatus = document.getElementById('retry-status');
  const btnRetry = document.getElementById('btn-retry-connection');
  
  if (btnRetry) btnRetry.disabled = true;
  if (retryStatus) retryStatus.textContent = 'Tentando reconectar...';
  
  firebaseRetryCount = 0; // Resetar contador de retry
  
  try {
    await initFirebase();
    hideErrorScreens();
    if (btnRetry) btnRetry.disabled = false;
    if (retryStatus) retryStatus.textContent = '';
  } catch (err) {
    console.error('Erro ao tentar reconectar:', err);
    if (retryStatus) retryStatus.textContent = 'Falha ao reconectar. Tente novamente.';
    if (btnRetry) btnRetry.disabled = false;
  }
}

function restartApp() {
  location.reload();
}

// Expor funções globalmente para uso no HTML
window.updateLoadingText = updateLoadingText;
window.showErrorScreen = showErrorScreen;
window.showCriticalErrorScreen = showCriticalErrorScreen;
window.hideErrorScreens = hideErrorScreens;
window.retryConnection = retryConnection;
window.restartApp = restartApp;

async function initFirebase() {
  try {
    updateLoadingText('Conectando ao Firebase...');

    if (!firebaseConfig || firebaseConfig.apiKey === 'SUA_API_KEY' || !firebaseConfig.apiKey) {
      throw new Error('Firebase não configurado. Edite firebase-config.js');
    }

    const app = initializeApp(firebaseConfig);
    const auth = getAuth(app);
    
    // Habilitar persistência offline para funcionar sem internet
    const db = getFirestore(app, {
      cacheSizeBytes: 50 * 1024 * 1024 // 50MB cache para melhor performance
    });

    // Habilitar persistência offline com IndexedDB
    try {
      if (typeof enableMultiTabIndexedDbPersistence === 'function') {
        await enableMultiTabIndexedDbPersistence(db);
        console.log('✅ Persistência multi-tab habilitada');
      } else if (typeof enableIndexedDbPersistence === 'function') {
        await enableIndexedDbPersistence(db);
        console.log('✅ Persistência IndexedDB habilitada');
      }
    } catch (err) {
      if (err.code === 'failed-precondition') {
        console.warn('⚠️ Persistência já habilitada em outra aba');
      } else if (err.code === 'unimplemented') {
        console.warn('⚠️ Persistência não suportada neste navegador');
      } else {
        console.error('Erro ao habilitar persistência:', err);
      }
    }

    window.$auth = auth;
    window.$db = db;
    window.$firebase = {
      createUserWithEmailAndPassword,
      signInWithEmailAndPassword,
      signOut,
      onAuthStateChanged,
      updateProfile,
      sendPasswordResetEmail,
      verifyPasswordResetCode,
      confirmPasswordReset,
      doc,
      setDoc,
      getDoc,
      getDocFromCache,
      getDocFromServer,
      collection,
      addDoc,
      onSnapshot,
      updateDoc,
      serverTimestamp,
      query,
      where,
      orderBy,
      limit,
      getDocs
    };
    window.$firebaseReady = true;
    document.dispatchEvent(new Event("firebase-ready"));

    // Monitorar status de conexão
    window.addEventListener('online', () => {
      console.log('✅ Conexão restaurada');
      hideErrorScreens();
      if (typeof showToast === 'function') showToast('🟢 Conexão restaurada');
    });

    window.addEventListener('offline', () => {
      console.warn('⚠️ Sem conexão com a internet');
      if (typeof showToast === 'function') showToast('🔴 Sem conexão - Modo offline ativado');
    });

    // Limpar timeout
    if (firebaseInitTimeout) {
      clearTimeout(firebaseInitTimeout);
      firebaseInitTimeout = null;
    }

  } catch (err) {
    console.error("Firebase init:", err);

    // Tentar novamente se for erro de rede
    if (firebaseRetryCount < MAX_RETRIES && (err.code === 'network-error' || err.code === 'unavailable' || err.code === 'unauthenticated' || err.message?.includes('network'))) {
      firebaseRetryCount++;
      updateLoadingText(`Tentando reconectar (${firebaseRetryCount}/${MAX_RETRIES})...`);
      console.log(`Tentando novamente (${firebaseRetryCount}/${MAX_RETRIES})...`);
      firebaseInitTimeout = setTimeout(initFirebase, 2000);
      return;
    }

    // Se esgotou tentativas, mostrar tela de erro
    if (err.code === 'network-error' || err.code === 'unavailable' || err.message?.includes('network')) {
      showErrorScreen();
    } else {
      showCriticalErrorScreen();
    }
  }
}

// Timeout de segurança: se Firebase demorar muito, mostra tela de erro
// No celular, usa timeout maior devido a conexão mais lenta
const isMobile = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);
const firebaseTimeout = isMobile ? 10000 : 5000;
firebaseInitTimeout = setTimeout(() => {
  if (!window.$firebaseReady) {
    console.warn('Firebase init timeout - mostrando tela de erro');
    window.$firebaseReady = false;
    
    // Mostrar tela de erro de conexão
    showErrorScreen();
  }
}, firebaseTimeout);

// Inicializar Firebase
initFirebase();
