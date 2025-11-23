// Popup UI Logic - Enhanced Version

// Global variables
let allLogs = [];
let currentFilter = 'all';

// ==================== INITIALIZATION ====================
document.addEventListener('DOMContentLoaded', () => {
  console.log('Permission Analyzer popup loaded');
  initializePopup();
});

function initializePopup() {
  loadLogsFromStorage();
  setupEventListeners();
  setupStorageListener();
}

// ==================== LOAD LOGS FROM STORAGE ====================
function loadLogsFromStorage() {
  chrome.storage.local.get(['logs'], (result) => {
    if (chrome.runtime.lastError) {
      console.error('Error loading logs:', chrome.runtime.lastError);
      showError('Failed to load logs');
      return;
    }
    
    allLogs = result.logs || [];
    console.log('Loaded logs:', allLogs.length);
    
    updateStatistics();
    displayLogs();
  });
}

// ==================== EVENT LISTENERS ====================
function setupEventListeners() {
  // Export button
  const exportBtn = document.getElementById('exportBtn');
  if (exportBtn) {
    exportBtn.addEventListener('click', handleExportLogs);
  }

  // Clear button
  const clearBtn = document.getElementById('clearBtn');
  if (clearBtn) {
    clearBtn.addEventListener('click', handleClearLogs);
  }

  // Filter dropdown
  const filterSelect = document.getElementById('filterSelect');
  if (filterSelect) {
    filterSelect.addEventListener('change', (e) => {
      currentFilter = e.target.value;
      displayLogs();
      updateStatistics(); // Update stats based on filter
    });
  }
}

// Listen for real-time storage changes
function setupStorageListener() {
  chrome.storage.onChanged.addListener((changes, namespace) => {
    if (namespace === 'local' && changes.logs) {
      console.log('Logs updated in storage - reloading');
      loadLogsFromStorage();
    }
  });
}

// ==================== UPDATE STATISTICS ====================
function updateStatistics() {
  // Use filtered logs for stats if filter is active
  const logsToCount = currentFilter === 'all' 
    ? allLogs 
    : allLogs.filter(log => log.permission === currentFilter);

  const stats = {
    location: 0,
    microphone: 0,
    camera: 0,
    clipboard: 0,
    notifications: 0,
    total: logsToCount.length
  };

  // Count each permission type
  logsToCount.forEach(log => {
    const permission = log.permission.toLowerCase();
    
    if (permission.includes('location')) {
      stats.location++;
    } else if (permission.includes('microphone')) {
      stats.microphone++;
    } else if (permission.includes('camera')) {
      stats.camera++;
    } else if (permission.includes('clipboard')) {
      stats.clipboard++;
    } else if (permission.includes('notification')) {
      stats.notifications++;
    }
  });

  // Update UI with animation
  updateStatElement('locationCount', stats.location);
  updateStatElement('micCount', stats.microphone);
  updateStatElement('cameraCount', stats.camera);
  updateStatElement('clipboardCount', stats.clipboard);
  updateStatElement('notificationCount', stats.notifications);
  updateStatElement('totalCount', stats.total);
}

function updateStatElement(id, value) {
  const element = document.getElementById(id);
  if (element) {
    // Add subtle animation
    element.style.transform = 'scale(1.1)';
    element.textContent = value;
    setTimeout(() => {
      element.style.transform = 'scale(1)';
    }, 200);
  }
}

// ==================== DISPLAY LOGS ====================
function displayLogs() {
  const container = document.getElementById('logsContainer');
  const emptyState = document.getElementById('emptyState');
  
  if (!container || !emptyState) return;

  // Filter logs based on selection
  let filteredLogs = allLogs;
  if (currentFilter !== 'all') {
    filteredLogs = allLogs.filter(log => log.permission === currentFilter);
  }

  // Clear existing log entries (but keep empty state)
  const existingLogs = container.querySelectorAll('.log-entry');
  existingLogs.forEach(log => log.remove());

  // Show/hide empty state
  if (filteredLogs.length === 0) {
    emptyState.style.display = 'block';
    const emptyText = emptyState.querySelector('p');
    if (currentFilter !== 'all') {
      emptyText.textContent = `No ${currentFilter} requests logged`;
    } else {
      emptyText.textContent = 'No permission requests logged yet';
    }
  } else {
    emptyState.style.display = 'none';
    
    // Display each log entry
    filteredLogs.forEach(log => {
      const logElement = createLogElement(log);
      container.appendChild(logElement);
    });
  }
}

// ==================== CREATE LOG ELEMENT ====================
function createLogElement(log) {
  const div = document.createElement('div');
  div.className = 'log-entry';
  
  const permissionClass = log.permission.toLowerCase().replace(/\s+/g, '-');
  const permissionIcon = getPermissionIcon(log.permission);
  const formattedTime = formatTimestamp(log.timestamp);
  const truncatedUrl = truncateUrl(log.url);

  div.innerHTML = `
    <div class="log-header">
      <span class="permission-badge ${permissionClass}">
        <span>${permissionIcon}</span>
        ${escapeHtml(log.permission)}
      </span>
      <span class="log-time">${formattedTime}</span>
    </div>
    <div class="log-domain">${escapeHtml(log.domain)}</div>
    <div class="log-url">${escapeHtml(truncatedUrl)}</div>
  `;

  return div;
}

// ==================== HELPER FUNCTIONS ====================

// Get icon for permission type
function getPermissionIcon(permission) {
  const icons = {
    'Location': '📍',
    'Microphone': '🎤',
    'Camera': '📷',
    'Clipboard Read': '📋',
    'Notifications': '🔔'
  };
  return icons[permission] || '🔐';
}

// Format timestamp to relative or absolute time
function formatTimestamp(timestamp) {
  const date = new Date(timestamp);
  const now = new Date();
  const diffMs = now - date;
  const diffMins = Math.floor(diffMs / 60000);
  const diffHours = Math.floor(diffMs / 3600000);
  const diffDays = Math.floor(diffMs / 86400000);

  // Less than 1 minute
  if (diffMins < 1) {
    return 'Just now';
  }
  
  // Less than 1 hour
  if (diffMins < 60) {
    return `${diffMins} min${diffMins !== 1 ? 's' : ''} ago`;
  }
  
  // Less than 24 hours
  if (diffHours < 24) {
    return `${diffHours} hour${diffHours !== 1 ? 's' : ''} ago`;
  }
  
  // Less than 7 days
  if (diffDays < 7) {
    return `${diffDays} day${diffDays !== 1 ? 's' : ''} ago`;
  }
  
  // Format as date and time
  return date.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: date.getFullYear() !== now.getFullYear() ? 'numeric' : undefined,
    hour: '2-digit',
    minute: '2-digit'
  });
}

// Truncate URL for display
function truncateUrl(url) {
  const maxLength = 65;
  if (url.length > maxLength) {
    return url.substring(0, maxLength - 3) + '...';
  }
  return url;
}

// Escape HTML to prevent XSS
function escapeHtml(text) {
  const map = {
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#039;'
  };
  return String(text).replace(/[&<>"']/g, m => map[m]);
}

// ==================== EXPORT LOGS ====================
function handleExportLogs() {
  if (allLogs.length === 0) {
    showToast('No logs to export. Browse some websites first!', 'warning');
    return;
  }

  try {
    const markdown = generateMarkdownReport();
    downloadMarkdownFile(markdown);
    showToast(`Exported ${allLogs.length} logs successfully!`, 'success');
  } catch (error) {
    console.error('Error exporting logs:', error);
    showToast('Failed to export logs. Please try again.', 'error');
  }
}

// Generate Markdown report
function generateMarkdownReport() {
  let markdown = '# 🔒 Permission Analyzer - Access Log Report\n\n';
  
  const exportDate = new Date().toLocaleString('en-US', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
  
  markdown += `**Report Generated:** ${exportDate}\n`;
  markdown += `**Total Permission Requests:** ${allLogs.length}\n\n`;
  markdown += '---\n\n';

  // Group logs by permission type
  const groupedLogs = {};
  allLogs.forEach(log => {
    if (!groupedLogs[log.permission]) {
      groupedLogs[log.permission] = [];
    }
    groupedLogs[log.permission].push(log);
  });

  // Generate section for each permission type
  const permissionOrder = ['Location', 'Microphone', 'Camera', 'Clipboard Read', 'Notifications'];
  
  permissionOrder.forEach(permission => {
    if (groupedLogs[permission]) {
      const logs = groupedLogs[permission];
      const icon = getPermissionIcon(permission);
      
      markdown += `## ${icon} ${permission} Requests (${logs.length})\n\n`;
      
      logs.forEach((log, index) => {
        const logDate = new Date(log.timestamp).toLocaleString();
        
        markdown += `### ${index + 1}. ${log.domain}\n\n`;
        markdown += `- **Timestamp:** ${logDate}\n`;
        markdown += `- **URL:** ${log.url}\n`;
        markdown += `- **Page Title:** ${log.tabTitle}\n`;
        markdown += `- **Tab ID:** ${log.tabId}\n\n`;
      });
      
      markdown += '---\n\n';
    }
  });

  markdown += '\n## 📊 Summary Statistics\n\n';
  Object.keys(groupedLogs).forEach(permission => {
    markdown += `- **${permission}:** ${groupedLogs[permission].length} requests\n`;
  });

  markdown += '\n---\n\n';
  markdown += '*Generated by Permission Analyzer - Privacy-focused browser permission monitoring*\n';
  markdown += '*All data stored locally | No tracking | No external requests*\n';

  return markdown;
}

// Download Markdown file
function downloadMarkdownFile(content) {
  const blob = new Blob([content], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, -5);
  const filename = `permission-analyzer-logs-${timestamp}.md`;
  
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  
  // Cleanup
  setTimeout(() => {
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, 100);
  
  console.log('Logs exported successfully:', filename);
}

// ==================== CLEAR LOGS ====================
function handleClearLogs() {
  if (allLogs.length === 0) {
    showToast('No logs to clear.', 'warning');
    return;
  }

  const confirmMessage = `Are you sure you want to delete all ${allLogs.length} log entries?\n\nThis action cannot be undone.`;
  
  if (confirm(confirmMessage)) {
    chrome.storage.local.set({ logs: [] }, () => {
      if (chrome.runtime.lastError) {
        console.error('Error clearing logs:', chrome.runtime.lastError);
        showToast('Failed to clear logs. Please try again.', 'error');
        return;
      }
      
      allLogs = [];
      currentFilter = 'all';
      document.getElementById('filterSelect').value = 'all';
      updateStatistics();
      displayLogs();
      
      showToast('All logs cleared successfully!', 'success');
      console.log('All logs cleared successfully');
    });
  }
}

// ==================== UI FEEDBACK ====================

function showToast(message, type = 'info') {
  // Simple toast notification (you can enhance this)
  console.log(`[${type.toUpperCase()}] ${message}`);
  // For now, use alert for important messages
  if (type === 'error') {
    alert(message);
  }
}

function showError(message) {
  console.error('Error:', message);
  const emptyState = document.getElementById('emptyState');
  if (emptyState) {
    emptyState.style.display = 'block';
    emptyState.querySelector('p').textContent = 'Error loading data';
    emptyState.querySelector('small').textContent = message;
  }
}

// ==================== ERROR HANDLING ====================
window.addEventListener('error', (event) => {
  console.error('Popup error:', event.error);
});

// Log when popup is closed
window.addEventListener('unload', () => {
  console.log('Permission Analyzer popup closed');
});