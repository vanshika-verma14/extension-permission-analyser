// Background Service Worker - FIXED Permission Detection (No False Positives)
// This version only logs ACTUAL permission requests, not existing grants

const tabPermissions = new Map(); // Track per-tab permission states
const recentLogs = new Map(); // Prevent duplicates
const DUPLICATE_WINDOW = 5000; // 5 seconds

// Initialize extension
chrome.runtime.onInstalled.addListener(() => {
  console.log('🔒 Permission Analyzer v2.1 - Fixed Detection Active');
  
  chrome.storage.local.get(['logs'], (result) => {
    if (!result.logs) {
      chrome.storage.local.set({ logs: [] }, () => {
        console.log('Storage initialized');
        updateBadge(0);
      });
    } else {
      updateBadge(result.logs.length);
    }
  });
  
  // Start monitoring all existing tabs
  chrome.tabs.query({}, (tabs) => {
    tabs.forEach(tab => {
      if (tab.url && !tab.url.startsWith('chrome://')) {
        startMonitoringTab(tab.id, tab.url);
      }
    });
  });
});

// Listen for tab updates (page load, navigation)
chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.status === 'complete' && tab.url && !tab.url.startsWith('chrome://')) {
    console.log('📄 Tab loaded:', tab.url);
    startMonitoringTab(tabId, tab.url);
  }
});

// Listen for new tabs
chrome.tabs.onCreated.addListener((tab) => {
  if (tab.url && !tab.url.startsWith('chrome://')) {
    startMonitoringTab(tab.id, tab.url);
  }
});

// Clean up closed tabs
chrome.tabs.onRemoved.addListener((tabId) => {
  tabPermissions.delete(tabId);
});

// Start monitoring a specific tab
function startMonitoringTab(tabId, url) {
  console.log('🔍 Starting monitor for tab:', tabId, url);
  
  // Inject permission checker script
  chrome.scripting.executeScript({
    target: { tabId: tabId },
    func: checkPermissionsInPage,
    world: 'MAIN' // Run in page context for better access
  }).catch(err => {
    console.log('Script injection failed (likely restricted page):', err.message);
  });
  
  // Also inject API hooks for immediate detection
  chrome.scripting.executeScript({
    target: { tabId: tabId },
    func: hookPermissionAPIs,
    world: 'MAIN'
  }).catch(err => {
    console.log('API hook injection failed:', err.message);
  });
  
  // Content script for message passing
  chrome.scripting.executeScript({
    target: { tabId: tabId },
    func: setupMessageListener,
    world: 'ISOLATED'
  }).catch(err => {
    console.log('Message listener failed:', err.message);
  });
}

// Function to hook into actual API calls (runs in page context)
function hookPermissionAPIs() {
  console.log('🎣 Hooking permission APIs');
  
  // ==================== GEOLOCATION ====================
  if (navigator.geolocation) {
    const origGetCurrentPosition = navigator.geolocation.getCurrentPosition;
    const origWatchPosition = navigator.geolocation.watchPosition;
    
    navigator.geolocation.getCurrentPosition = function(...args) {
      console.log('🌍 GEOLOCATION API CALLED');
      window.postMessage({
        type: 'PERMISSION_API_CALLED',
        permission: 'Location',
        api: 'getCurrentPosition'
      }, '*');
      return origGetCurrentPosition.apply(this, args);
    };
    
    navigator.geolocation.watchPosition = function(...args) {
      console.log('🌍 GEOLOCATION WATCH API CALLED');
      window.postMessage({
        type: 'PERMISSION_API_CALLED',
        permission: 'Location',
        api: 'watchPosition'
      }, '*');
      return origWatchPosition.apply(this, args);
    };
  }
  
  // ==================== MEDIA DEVICES ====================
  if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
    const origGetUserMedia = navigator.mediaDevices.getUserMedia;
    
    navigator.mediaDevices.getUserMedia = function(constraints) {
      console.log('🎥 GETUSERMEDIA API CALLED:', constraints);
      
      if (constraints) {
        if (constraints.audio) {
          window.postMessage({
            type: 'PERMISSION_API_CALLED',
            permission: 'Microphone',
            api: 'getUserMedia'
          }, '*');
        }
        if (constraints.video) {
          window.postMessage({
            type: 'PERMISSION_API_CALLED',
            permission: 'Camera',
            api: 'getUserMedia'
          }, '*');
        }
      }
      
      return origGetUserMedia.call(this, constraints);
    };
  }
  
  // ==================== CLIPBOARD ====================
  if (navigator.clipboard) {
    if (navigator.clipboard.read) {
      const origRead = navigator.clipboard.read;
      navigator.clipboard.read = function(...args) {
        console.log('📋 CLIPBOARD READ API CALLED');
        window.postMessage({
          type: 'PERMISSION_API_CALLED',
          permission: 'Clipboard Read',
          api: 'clipboard.read'
        }, '*');
        return origRead.apply(this, args);
      };
    }
    
    if (navigator.clipboard.readText) {
      const origReadText = navigator.clipboard.readText;
      navigator.clipboard.readText = function(...args) {
        console.log('📋 CLIPBOARD READTEXT API CALLED');
        window.postMessage({
          type: 'PERMISSION_API_CALLED',
          permission: 'Clipboard Read',
          api: 'clipboard.readText'
        }, '*');
        return origReadText.apply(this, args);
      };
    }
  }
  
  // ==================== NOTIFICATIONS ====================
  if (window.Notification && Notification.requestPermission) {
    const origRequestPermission = Notification.requestPermission;
    
    Notification.requestPermission = function(...args) {
      console.log('🔔 NOTIFICATION REQUEST API CALLED');
      window.postMessage({
        type: 'PERMISSION_API_CALLED',
        permission: 'Notifications',
        api: 'Notification.requestPermission'
      }, '*');
      return origRequestPermission.apply(this, args);
    };
  }
  
  console.log('✅ All API hooks installed');
}

// Function to check permission states (ONLY for validation, not primary detection)
function checkPermissionsInPage() {
  console.log('🔍 Permission state checker active (backup only)');
  
  const checker = {
    baselineSet: false,
    baseline: {},
    
    async setBaseline() {
      // Record initial permission states when page loads
      const permissions = [
        { name: 'geolocation', label: 'Location' },
        { name: 'camera', label: 'Camera' },
        { name: 'microphone', label: 'Microphone' },
        { name: 'notifications', label: 'Notifications' }
      ];
      
      for (const perm of permissions) {
        try {
          const result = await navigator.permissions.query({ name: perm.name });
          this.baseline[perm.name] = result.state;
          console.log(`📊 Baseline: ${perm.label} = ${result.state}`);
        } catch (err) {
          // Permission not queryable
        }
      }
      
      this.baselineSet = true;
    },
    
    async checkChanges() {
      if (!this.baselineSet) return;
      
      const permissions = [
        { name: 'geolocation', label: 'Location' },
        { name: 'camera', label: 'Camera' },
        { name: 'microphone', label: 'Microphone' },
        { name: 'notifications', label: 'Notifications' }
      ];
      
      for (const perm of permissions) {
        try {
          const result = await navigator.permissions.query({ name: perm.name });
          const oldState = this.baseline[perm.name];
          
          // Only log if changed from prompt/denied to granted
          if (result.state === 'granted' && oldState !== 'granted') {
            console.log(`✅ ${perm.label} state changed: ${oldState} → granted`);
            
            window.postMessage({
              type: 'PERMISSION_STATE_CHANGE',
              permission: perm.label,
              oldState: oldState,
              newState: 'granted'
            }, '*');
            
            this.baseline[perm.name] = result.state;
          }
        } catch (err) {
          // Ignore
        }
      }
    },
    
    async startMonitoring() {
      // Set baseline immediately
      await this.setBaseline();
      
      // Then check for changes every 3 seconds
      setInterval(() => this.checkChanges(), 3000);
    }
  };
  
  checker.startMonitoring();
}

// Message listener (runs in isolated world)
function setupMessageListener() {
  console.log('📨 Message listener active');
  
  window.addEventListener('message', (event) => {
    if (event.source !== window) return;
    
    if (event.data && event.data.type === 'PERMISSION_API_CALLED') {
      console.log('🚨 API CALL DETECTED:', event.data.permission);
      
      chrome.runtime.sendMessage({
        type: 'PERMISSION_DETECTED',
        permission: event.data.permission,
        source: 'api_call'
      }).catch(err => console.error('Message send failed:', err));
    }
    
    if (event.data && event.data.type === 'PERMISSION_STATE_CHANGE') {
      console.log('📊 STATE CHANGE DETECTED:', event.data.permission);
      
      chrome.runtime.sendMessage({
        type: 'PERMISSION_DETECTED',
        permission: event.data.permission,
        source: 'state_change'
      }).catch(err => console.error('Message send failed:', err));
    }
  });
}

// Listen for messages from content scripts
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  console.log('📬 Message received:', message.type, message.permission, 'from', message.source);
  
  if (message.type === 'PERMISSION_DETECTED') {
    if (sender.tab) {
      logPermissionAccess(message.permission, sender.tab, message.source);
    }
  }
  return true;
});

// Log permission access with deduplication
function logPermissionAccess(permissionType, tab, source) {
  try {
    const domain = extractDomain(tab.url);
    const dedupeKey = `${domain}-${permissionType}`;
    const now = Date.now();
    
    // Check for duplicates
    const lastLog = recentLogs.get(dedupeKey);
    if (lastLog && (now - lastLog) < DUPLICATE_WINDOW) {
      console.log('⏭️ Duplicate ignored:', permissionType, 'from', domain);
      return;
    }
    
    recentLogs.set(dedupeKey, now);
    
    // Create log entry
    const logEntry = {
      id: `${now}-${Math.random().toString(36).substr(2, 9)}`,
      permission: permissionType,
      domain: domain,
      url: tab.url,
      timestamp: new Date().toISOString(),
      tabId: tab.id,
      tabTitle: tab.title || 'Unknown',
      detectionMethod: source // Track how we detected it
    };
    
    console.log('💾 Saving log:', logEntry);
    
    // Save to storage
    chrome.storage.local.get(['logs'], (result) => {
      let logs = result.logs || [];
      logs.unshift(logEntry);
      
      // Keep last 1000
      if (logs.length > 1000) {
        logs = logs.slice(0, 1000);
      }
      
      chrome.storage.local.set({ logs }, () => {
        console.log('✅ Log saved successfully');
        updateBadge(logs.length);
        
        // Show notification
        chrome.notifications.create({
          type: 'basic',
          iconUrl: 'icons/icon48.png',
          title: 'Permission Detected',
          message: `${domain} accessed ${permissionType}`,
          priority: 1
        });
      });
    });
  } catch (error) {
    console.error('❌ Error logging:', error);
  }
}

// Update badge
function updateBadge(count) {
  if (count > 0) {
    chrome.action.setBadgeText({ text: count.toString() });
    chrome.action.setBadgeBackgroundColor({ color: '#667eea' });
  } else {
    chrome.action.setBadgeText({ text: '' });
  }
}

// Extract domain from URL
function extractDomain(url) {
  try {
    const urlObj = new URL(url);
    return urlObj.hostname;
  } catch (error) {
    return 'Unknown';
  }
}

// Periodic cleanup
setInterval(() => {
  const now = Date.now();
  for (const [key, timestamp] of recentLogs.entries()) {
    if (now - timestamp > DUPLICATE_WINDOW * 2) {
      recentLogs.delete(key);
    }
  }
}, 30000);

console.log('🚀 Background service worker ready');