async function handleChangePassword() {
  if (!isAdminMode && !isModeratorMode) return
  const oldPw = oldPasswordInput.value
  const newPw = newPasswordInput.value
  if (!oldPw || !newPw) {
    alert("Please fill both fields")
    return
  }
  try {
    const oldHash = await sha256Hex(oldPw)
    const newHash = await sha256Hex(newPw)

    // Determine which role is changing based on matching old hash
    if (adminHash && oldHash === adminHash) {
      adminHash = newHash
    } else if (modHash && oldHash === modHash) {
      modHash = newHash
    } else if (!adminHash && oldPw === ADMIN_PASSWORD) {
      // First-run fallback: allow changing legacy admin
      adminHash = newHash
    } else if (!modHash && oldPw === MODERATOR_PASSWORD) {
      // First-run fallback: allow changing legacy moderator
      modHash = newHash
    } else {
      alert("Old password is incorrect")
      return
    }

    await saveMessages()
    hideChangePasswordModal()
    alert("Password updated")
  } catch (err) {
    console.error("Failed to change password:", err)
    alert("Failed to change password")
  }
}
// Configuration
// Legacy constants (no longer used directly once hashes are present)
const ADMIN_PASSWORD = "09216488680"
const MODERATOR_PASSWORD = "tekidekicutie" // Added moderator password
const JSONBIN_API_KEY = "$2a$10$MwAhGnNjNZEg980Z.ROiqeAf.z9GRi5UENmCRtx0kehhWhOk9Tvtq" // Replace with your JSONBin MASTER KEY (required for delete functionality)
const JSONBIN_BIN_ID = "68d2a1d4ae596e708ff8ba3d" // Replace with your JSONBin bin ID
const JSONBIN_BASE_URL = "https://api.jsonbin.io/v3"
const AUTO_DELETE_DAYS = 3 // Messages older than this will be auto-deleted (disabled below)

const COLORS = [
  { name: "Joy", color: "#FFD700" }, // Yellow
  { name: "Sadness", color: "#4169E1" }, // Blue
  { name: "Anger", color: "#DC143C" }, // Red
  { name: "Disgust", color: "#32CD32" }, // Green
  { name: "Fear", color: "#8A2BE2" }, // Purple
  { name: "Anxiety", color: "#FF8C00" }, // Orange
  { name: "Envy", color: "#98FB98" }, // Light Green/Mint
  { name: "Embarrassment", color: "#FFB6C1" }, // Pink
  { name: "Boredom", color: "#808080" }, // Gray
  { name: "Nostalgia", color: "#40E0D0" }, // Turquoise
]

const REACTIONS = [
  { emoji: "❤️", name: "Love", key: "love" },
  { emoji: "😂", name: "HAHA", key: "haha" },
  { emoji: "😢", name: "Sad", key: "sad" },
  { emoji: "😠", name: "Angry", key: "angry" },
  { emoji: "😮", name: "Wow", key: "wow" },
  { emoji: "👍", name: "Like", key: "like" },
]

// State
let messages = []
let deletedMessages = [] // Track deleted messages
let deletedMessageIds = new Set() // Track deleted message IDs for filtering
let selectedColor = COLORS[0].color
let isAdminMode = false
let isModeratorMode = false // Added moderator mode state
let isLoading = false
const selectedMessages = new Set() // Track selected messages for bulk delete
let isMultiSelectMode = false // Track if we're in multi-select mode
let isTypingComment = false // Prevent auto-refresh while typing comments

// Auth persistence
const AUTH_ROLE_KEY = "forum-auth-role" // 'admin' | 'moderator' (used for current session only)
const AUTH_REMEMBER_KEY = "forum-auth-remember" // '1' to allow restoring across reloads (disabled by default)
let adminHash = null
let modHash = null
let clientIp = null // Cached client IP for message attribution

// Crypto helpers
async function sha256Hex(input) {
  const enc = new TextEncoder()
  const data = enc.encode(input)
  const digest = await crypto.subtle.digest('SHA-256', data)
  return Array.from(new Uint8Array(digest)).map(b => b.toString(16).padStart(2, '0')).join('')
}

// DOM Elements
const messageInput = document.getElementById("messageInput")
const nameInput = document.getElementById("nameInput")
const nicknameInput = document.getElementById("nicknameInput") // Added nickname input element
const submitBtn = document.getElementById("submitBtn")
const messagesContainer = document.getElementById("messagesContainer")
const noMessages = document.getElementById("noMessages")
const passwordModal = document.getElementById("passwordModal")
const passwordInput = document.getElementById("passwordInput")
const loginBtn = document.getElementById("loginBtn")
const cancelBtn = document.getElementById("cancelBtn")
const colorPalette = document.getElementById("colorPalette")
const adminControls = document.getElementById("adminControls")
const selectAllBtn = document.getElementById("selectAllBtn")
const deselectAllBtn = document.getElementById("deselectAllBtn")
const deleteSelectedBtn = document.getElementById("deleteSelectedBtn")
const selectedCount = document.getElementById("selectedCount")
const deletedMessagesBtn = document.getElementById("deletedMessagesBtn")
const deletedMessagesModal = document.getElementById("deletedMessagesModal")
const deletedMessagesList = document.getElementById("deletedMessagesList")
const closeDeletedModal = document.querySelector(".close-deleted-modal")
// Change Password Modal elements
const changePasswordModal = document.getElementById("changePasswordModal")
const oldPasswordInput = document.getElementById("oldPasswordInput")
const newPasswordInput = document.getElementById("newPasswordInput")
const changePasswordBtn = document.getElementById("changePasswordBtn")
const cancelChangePasswordBtn = document.getElementById("cancelChangePasswordBtn")

// Initialize
document.addEventListener("DOMContentLoaded", () => {
  restoreAuthFromStorage()
  loadMessages()
  loadDeletedMessages()
  createColorPalette()
  setupEventListeners()
  updateSubmitButton()
  setupSecretAdminAccess()
  checkUrlForAdminAccess() // Check URL for admin access on page load
  // Disabled scheduled cleanup to prevent unintended deletions
  // Fetch client IP in the background (best-effort)
  fetchClientIpOnce().catch(() => {})
})

// Create color palette
function createColorPalette() {
  COLORS.forEach((colorObj, index) => {
    const colorOption = document.createElement("div")
    colorOption.className = "color-option"
    colorOption.style.backgroundColor = colorObj.color
    colorOption.title = colorObj.name
    if (index === 0) colorOption.classList.add("selected")

    colorOption.addEventListener("click", () => {
      document.querySelectorAll(".color-option").forEach((opt) => opt.classList.remove("selected"))
      colorOption.classList.add("selected")
      selectedColor = colorObj.color
    })

    colorPalette.appendChild(colorOption)
  })
}

// Event listeners
function setupEventListeners() {
  messageInput.addEventListener("input", updateSubmitButton)
  nameInput.addEventListener("input", updateSubmitButton) // Added name input validation
  submitBtn.addEventListener("click", submitMessage)
  loginBtn.addEventListener("click", handleLogin)
  cancelBtn.addEventListener("click", hidePasswordModal)

  if (selectAllBtn) selectAllBtn.addEventListener("click", selectAllMessages)
  if (deselectAllBtn) deselectAllBtn.addEventListener("click", deselectAllMessages)
  if (deleteSelectedBtn) deleteSelectedBtn.addEventListener("click", deleteSelectedMessages)
  if (deletedMessagesBtn) deletedMessagesBtn.addEventListener("click", openDeletedMessagesModal)
  if (closeDeletedModal) closeDeletedModal.addEventListener("click", closeDeletedMessagesModal)

  if (changePasswordBtn) changePasswordBtn.addEventListener("click", handleChangePassword)
  if (cancelChangePasswordBtn) cancelChangePasswordBtn.addEventListener("click", hideChangePasswordModal)

  passwordInput.addEventListener("keypress", (e) => {
    if (e.key === "Enter") handleLogin()
  })

  messageInput.addEventListener("keypress", (e) => {
    if (e.key === "Enter" && e.ctrlKey) submitMessage()
  })

  // Delegate comment submit clicks
  messagesContainer.addEventListener("click", async (e) => {
    const target = e.target
    if (target && target.classList.contains("comment-submit")) {
      const formEl = target.closest(".comment-form")
      if (!formEl) return
      const messageId = formEl.getAttribute("data-message-id")
      const nicknameEl = formEl.querySelector(".comment-nickname")
      const inputEl = formEl.querySelector(".comment-input")
      const nickname = (nicknameEl?.value || "").trim()
      const text = (inputEl?.value || "").trim()

      if (!nickname) {
        nicknameEl && nicknameEl.classList.add("input-error")
        setTimeout(() => nicknameEl && nicknameEl.classList.remove("input-error"), 1500)
        nicknameEl && nicknameEl.focus()
        return
      }

      if (!text) {
        inputEl && inputEl.classList.add("input-error")
        setTimeout(() => inputEl && inputEl.classList.remove("input-error"), 1500)
        inputEl && inputEl.focus()
        return
      }

      await submitComment(messageId, nickname, text)
      if (inputEl) inputEl.value = ""
    }

    // Handle admin/mod comment delete
    if (target && target.classList.contains("comment-delete")) {
      if (!isAdminMode && !isModeratorMode) return
      const messageId = target.getAttribute("data-message-id")
      const commentId = target.getAttribute("data-comment-id")
      if (!messageId || !commentId) return
      if (!confirm("Delete this comment?")) return
      await deleteComment(messageId, commentId)
    }
  })

  // Detect typing activity in comment fields to pause auto-refresh
  messagesContainer.addEventListener("focusin", (e) => {
    const t = e.target
    if (t && (t.classList?.contains("comment-input") || t.classList?.contains("comment-nickname"))) {
      isTypingComment = true
    }
  })

  messagesContainer.addEventListener("focusout", () => {
    // If no comment inputs are focused, allow refresh again
    const anyFocused = !!messagesContainer.querySelector('.comment-form :focus')
    if (!anyFocused) {
      isTypingComment = false
    }
  })

  messagesContainer.addEventListener("input", (e) => {
    const t = e.target
    if (t && (t.classList?.contains("comment-input") || t.classList?.contains("comment-nickname"))) {
      isTypingComment = true
    }
  })

  // Also pause auto-refresh while composing a new post (message/name/nickname fields)
  ;[messageInput, nameInput, nicknameInput].forEach((el) => {
    if (!el) return
    el.addEventListener("focus", () => { isTypingComment = true })
    el.addEventListener("input", () => { isTypingComment = true })
    el.addEventListener("blur", () => {
      const anyFocused = document.activeElement && (
        document.activeElement === messageInput ||
        document.activeElement === nameInput ||
        document.activeElement === nicknameInput ||
        !!messagesContainer.querySelector('.comment-form :focus')
      )
      if (!anyFocused) {
        isTypingComment = false
      }
    })
  })
}

// Update submit button state
function updateSubmitButton() {
  const hasMessage = messageInput.value.trim().length > 0
  // Remove name requirement from button state - always enable if message exists
  submitBtn.disabled = !hasMessage || isLoading
}

// Submit message
async function submitMessage() {
  const messageText = messageInput.value.trim()
  const nameText = nameInput.value.trim()
  const nicknameText = nicknameInput.value.trim()

  // Clear any existing error states
  clearValidationErrors()

  if (!messageText) {
    // Focus on message input if empty
    messageInput.focus()
    return
  }

  if (!nameText) {
    // Show validation error for name field
    showNameValidationError()
    return
  }

  if (isLoading) return

  const generatedId = (typeof crypto !== 'undefined' && crypto.randomUUID) ? crypto.randomUUID() : (Date.now().toString() + '_' + Math.random().toString(36).slice(2))
  const ip = await fetchClientIpOnce().catch(() => null)
  const message = {
    id: generatedId,
    text: messageText,
    color: selectedColor,
    name: nameText,
    nickname: nicknameText || null,
    timestamp: new Date().toISOString(),
    isAnonymous: false,
    reactions: {
      love: 0,
      haha: 0,
      sad: 0,
      angry: 0,
      wow: 0,
      like: 0,
    },
    userReactions: {},
    comments: [],
    deleted: false,
    ip: ip || null
  }

  // Show loading state
  isLoading = true
  submitBtn.disabled = true
  submitBtn.textContent = "Posting..."

  try {
    messages.unshift(message)
    await saveMessages()
    renderMessages()

    // Reset form
    messageInput.value = ""
    nameInput.value = ""
    nicknameInput.value = ""
    selectedColor = COLORS[Math.floor(Math.random() * COLORS.length)].color
    updateColorSelection()
  } catch (error) {
    console.error("Failed to post message:", error)
    alert("Failed to post message. Please try again.")
    messages.shift()
  } finally {
    isLoading = false
    submitBtn.textContent = "Submit Anonymously"
    updateSubmitButton()
  }
}

// Load messages from JSONBin with improved error handling
async function loadMessages() {
  try {
    const response = await fetch(`${JSONBIN_BASE_URL}/b/${JSONBIN_BIN_ID}/latest`, {
      headers: {
        "X-Master-Key": JSONBIN_API_KEY,
      },
    })

    if (response.ok) {
      const data = await response.json()
      const serverMessages = (data && data.record && Array.isArray(data.record.messages)) ? data.record.messages : []
      // Load password hashes if present
      adminHash = data && data.record && data.record.auth && typeof data.record.auth.adminHash === 'string' ? data.record.auth.adminHash : null
      modHash = data && data.record && data.record.auth && typeof data.record.auth.modHash === 'string' ? data.record.auth.modHash : null

      // Use server messages as source of truth; DO NOT auto-delete here
      messages = serverMessages

      localStorage.setItem("forum-messages", JSON.stringify(messages))
    } else {
      // If server fails, use local messages
      messages = getLocalMessages()
      console.warn("Server unavailable, using local messages")
    }
  } catch (error) {
    console.error("Failed to load messages:", error)
    // Fallback to localStorage if online fails
    messages = getLocalMessages()
  }
  renderMessages()
}

function getLocalMessages() {
  try {
    const saved = localStorage.getItem("forum-messages")
    return saved ? JSON.parse(saved) : []
  } catch (error) {
    console.error("Failed to parse local messages:", error)
    return []
  }
}

function mergeMessages(serverMessages, localMessages) {
  // Only merge if we have unsent local messages (messages not on server)
  const messageMap = new Map()

  // Add server messages first (they are the source of truth)
  serverMessages.forEach((msg) => messageMap.set(msg.id, msg))

  // Only add local messages that are very recent (less than 5 minutes old)
  // This prevents old deleted messages from being restored
  const fiveMinutesAgo = new Date(Date.now() - 5 * 60 * 1000)
  localMessages.forEach((msg) => {
    const messageDate = new Date(msg.timestamp)
    if (!messageMap.has(msg.id) && messageDate > fiveMinutesAgo) {
      messageMap.set(msg.id, msg)
    }
  })

  // Convert back to array and sort by timestamp (newest first)
  return Array.from(messageMap.values()).sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp))
}

// Render messages
function renderMessages() {
  // Filter out deleted messages for regular users
  const visibleMessages = messages.filter(msg => !deletedMessageIds.has(msg.id) && !msg.deleted)
  
  if (visibleMessages.length === 0) {
    noMessages.style.display = "block"
    messagesContainer.innerHTML = '<p class="no-messages">No messages yet. Be the first to share something.</p>'
    // Keep admin controls visibility accurate even when there are no posts
    if (adminControls) {
      adminControls.style.display = isAdminMode || isModeratorMode ? "block" : "none"
    }
    // Ensure deleted messages button visibility is correct for admin/mod
    if (deletedMessagesBtn) {
      deletedMessagesBtn.style.display = (isAdminMode || isModeratorMode) ? "block" : "none"
    }
    return
  }

  noMessages.style.display = "none"
  messagesContainer.innerHTML = ""

  if (adminControls) {
    adminControls.style.display = isAdminMode || isModeratorMode ? "block" : "none" // Show controls for both admin and moderator
  }

  // Show/hide deleted messages button based on admin/moderator status
  if (deletedMessagesBtn) {
    deletedMessagesBtn.style.display = (isAdminMode || isModeratorMode) ? "block" : "none"
  }

  const userId = getAnonymousUserId()

  visibleMessages.forEach((message) => {
    const messageCard = document.createElement("div")
    messageCard.className = "message-card"
    messageCard.dataset.messageId = message.id

    const emotionBackground = getEmotionBackground(message.color)
    messageCard.style.backgroundColor = emotionBackground

    const selectionCheckbox =
      isAdminMode || isModeratorMode // Always show checkboxes in admin/mod mode
        ? `<input type="checkbox" class="message-checkbox" data-message-id="${message.id}" 
               ${selectedMessages.has(message.id) ? "checked" : ""} 
               onchange="toggleMessageSelection('${message.id}')">`
        : ""

    const deleteButton =
      isAdminMode || isModeratorMode // Always show delete button for admin/moderator
        ? `<button class="delete-btn" onclick="deleteMessage('${message.id}')" title="Delete Message">🗑️</button>`
        : ""

    const adminInfo = isAdminMode
      ? `
            <div class="admin-info">
                <strong>Admin Only:</strong> ${message.name || "No name provided"} | 
                ${new Date(message.timestamp).toLocaleString()}${message.ip ? ` | IP: ${message.ip}` : ''}
                ${deleteButton}
            </div>
        `
      : isModeratorMode
        ? `
            <div class="admin-info">
                <strong>Moderator:</strong> ${new Date(message.timestamp).toLocaleString()}
                ${deleteButton}
            </div>
        `
        : ""

    const reactions = message.reactions || {
      love: 0,
      haha: 0,
      sad: 0,
      angry: 0,
      wow: 0,
      like: 0,
    }

    const userReactions = message.userReactions || {}
    const userCurrentReaction = userReactions[userId]

    const reactionButtons = REACTIONS.map((reaction) => {
      const count = reactions[reaction.key] || 0
      const isSelected = userCurrentReaction === reaction.key
      const buttonClass = isSelected ? "reaction-btn selected" : "reaction-btn"

      return `
        <button class="${buttonClass}" onclick="addReaction('${message.id}', '${reaction.key}')" title="${reaction.name}">
          ${reaction.emoji} ${count > 0 ? count : ""}
        </button>
      `
    }).join("")

    const displayName = message.nickname || "Anonymous"

    const commentsHtml = (message.comments || [])
      .map((c) => {
        const commenter = escapeHtml(c.nickname || "Anonymous")
        const time = new Date(c.timestamp).toLocaleString()
        const safeText = escapeHtml((c.text || "").toString())
        const deleteBtn = (isAdminMode || isModeratorMode)
          ? `<button class="comment-delete" data-message-id="${message.id}" data-comment-id="${c.id}">Delete</button>`
          : ""
        return `
          <div class="comment-item">
            <div class="comment-meta">
              <span class="comment-author">${commenter}</span>
              <span class="comment-time">${time}</span>
            </div>
            <div class="comment-text">${safeText}</div>
            ${deleteBtn}
          </div>
        `
      })
      .join("")

    messageCard.innerHTML = `
            <div class="message-header">
                ${selectionCheckbox}
                <div class="message-color" style="background-color: ${message.color}"></div>
                <div class="message-content">
                    <div class="message-nickname-header">
                        <span class="message-nickname">${displayName}</span>
                        <span class="message-date">${formatTimeThenDate(message.timestamp)}</span>
                    </div>
                    <p class="message-text">${escapeHtml(message.text)}</p>
                    <div class="message-reactions">
                        ${reactionButtons}
                    </div>
                    ${adminInfo}
                    <div class="comments-section">
                      <div class="comments-list">
                        ${commentsHtml || ""}
                      </div>
                      <div class="comment-form" data-message-id="${message.id}">
                        <input type="text" class="comment-nickname" placeholder="Nickname (required)" />
                        <input type="text" class="comment-input" placeholder="Write a comment..." />
                        <button class="comment-submit">Comment</button>
                      </div>
                    </div>
                </div>
            </div>
        `

    messagesContainer.appendChild(messageCard)
  })

  if (selectedCount) {
    selectedCount.textContent = selectedMessages.size
  }

  updateDeleteSelectedButtonState()
}

// Admin functionality
function toggleAdmin() {
  if (isAdminMode || isModeratorMode) {
    // Check both admin and moderator modes
    exitAdminMode()
  } else {
    showPasswordModal()
  }
}

function showPasswordModal() {
  passwordModal.classList.add("show")
  passwordInput.focus()
}

function hidePasswordModal() {
  passwordModal.classList.remove("show")
  passwordInput.value = ""
}

function showChangePasswordModal() {
  changePasswordModal.classList.add("show")
  oldPasswordInput.value = ""
  newPasswordInput.value = ""
  oldPasswordInput.focus()
}

function hideChangePasswordModal() {
  changePasswordModal.classList.remove("show")
}

async function handleLogin() {
  const password = passwordInput.value
  const inputHash = await sha256Hex(password)

  // Prefer server-stored hashes if present
  if (adminHash && inputHash === adminHash) {
    isAdminMode = true
    isModeratorMode = false
    localStorage.setItem(AUTH_ROLE_KEY, 'admin')
    hidePasswordModal()
    renderMessages()
    toggleSetupButtonVisibility()
    console.log("Admin mode activated")
    return
  }

  if (modHash && inputHash === modHash) {
    isModeratorMode = true
    isAdminMode = false
    localStorage.setItem(AUTH_ROLE_KEY, 'moderator')
    hidePasswordModal()
    renderMessages()
    toggleSetupButtonVisibility()
    console.log("Moderator mode activated")
    return
  }

  // Fallback to legacy constants if hashes not set yet (first-run)
  if (!adminHash && password === ADMIN_PASSWORD) {
    isAdminMode = true
    isModeratorMode = false
    localStorage.setItem(AUTH_ROLE_KEY, 'admin')
    hidePasswordModal()
    renderMessages()
    toggleSetupButtonVisibility()
    console.log("Admin mode activated (legacy)")
    return
  }
  if (!modHash && password === MODERATOR_PASSWORD) {
    isModeratorMode = true
    isAdminMode = false
    localStorage.setItem(AUTH_ROLE_KEY, 'moderator')
    hidePasswordModal()
    renderMessages()
    toggleSetupButtonVisibility()
    console.log("Moderator mode activated (legacy)")
    return
  }

  alert("Incorrect password")
  passwordInput.value = ""
  passwordInput.focus()
}

function restoreAuthFromStorage() {
  // Do NOT auto-restore by default to avoid unintended admin mode on load
  const remember = localStorage.getItem(AUTH_REMEMBER_KEY) === '1'
  if (!remember) {
    isAdminMode = false
    isModeratorMode = false
    return
  }
  const role = localStorage.getItem(AUTH_ROLE_KEY)
  if (role === 'admin') {
    isAdminMode = true
    isModeratorMode = false
  } else if (role === 'moderator') {
    isModeratorMode = true
    isAdminMode = false
  } else {
    isAdminMode = false
    isModeratorMode = false
  }
}

// Delete message function for admin and moderator (soft delete)
async function deleteMessage(messageId) {
  if ((!isAdminMode && !isModeratorMode) || isLoading) return

  if (confirm("Are you sure you want to delete this message?")) {
    isLoading = true

    try {
      const messageIndex = messages.findIndex(msg => msg.id === messageId)
      if (messageIndex === -1) return

      const message = messages[messageIndex]
      // Mark as deleted (soft delete) and retain in array
      message.deleted = true
      // Track locally for admin views and audit
      deletedMessageIds.add(messageId)
      deletedMessages.push({
        ...message,
        deletedAt: new Date().toISOString(),
        deletedBy: isAdminMode ? 'Admin' : 'Moderator',
        originalIndex: messageIndex
      })
      await saveMessages()
      
      await saveDeletedMessages()

      renderMessages()
      console.log("[v0] Message soft deleted successfully")
    } catch (error) {
      console.error("Failed to delete message:", error)
      alert("Failed to delete message. Please try again.")
      // Reload messages to restore state
      await loadMessages()
    } finally {
      isLoading = false
    }
  }
}

// Save messages to JSONBin with improved error handling
async function saveMessages() {
  const payload = { messages, auth: { adminHash, modHash } }

  try {
    const response = await fetch(`${JSONBIN_BASE_URL}/b/${JSONBIN_BIN_ID}`, {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        "X-Master-Key": JSONBIN_API_KEY,
      },
      body: JSON.stringify(payload),
    })

    if (!response.ok) {
      throw new Error(`Server error: ${response.status}`)
    }

    localStorage.setItem("forum-messages", JSON.stringify(messages))

    // Clear any unsent messages since they're now saved
    localStorage.removeItem("unsent-messages")

    console.log("[v0] Messages saved successfully to server and local storage updated")
  } catch (error) {
    console.error("Failed to save messages:", error)

    const unsentMessages = getUnsentMessages()
    const newUnsent = messages.filter((msg) => !unsentMessages.some((unsent) => unsent.id === msg.id))

    if (newUnsent.length > 0) {
      localStorage.setItem("unsent-messages", JSON.stringify([...unsentMessages, ...newUnsent]))
    }

    // Also save to main local storage
    localStorage.setItem("forum-messages", JSON.stringify(messages))
    throw error
  }
}

function getUnsentMessages() {
  try {
    const saved = localStorage.getItem("unsent-messages")
    return saved ? JSON.parse(saved) : []
  } catch (error) {
    console.error("Failed to parse unsent messages:", error)
    return []
  }
}

async function retryUnsentMessages() {
  const unsentMessages = getUnsentMessages()
  if (unsentMessages.length === 0) return

  try {
    // Merge unsent messages with current messages
    const currentIds = new Set(messages.map((m) => m.id))
    const newMessages = unsentMessages.filter((msg) => !currentIds.has(msg.id))

    if (newMessages.length > 0) {
      messages = [...newMessages, ...messages].sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp))

      await saveMessages()
      console.log(`Successfully saved ${newMessages.length} previously unsent messages`)
    }
  } catch (error) {
    console.error("Failed to retry unsent messages:", error)
  }
}

function updateColorSelection() {
  const colorOptions = document.querySelectorAll(".color-option")
  colorOptions.forEach((option) => {
    if (option.style.backgroundColor === selectedColor) {
      option.classList.add("selected")
    } else {
      option.classList.remove("selected")
    }
  })
}

async function fetchClientIpOnce() {
  if (clientIp) return clientIp
  try {
    const res = await fetch('https://api.ipify.org?format=json')
    if (!res.ok) throw new Error('ipify failed')
    const data = await res.json()
    clientIp = typeof data.ip === 'string' ? data.ip : null
  } catch (_) {
    clientIp = null
  }
  return clientIp
}

function getAnonymousUserId() {
  let userId = localStorage.getItem("anonymous-user-id")
  if (!userId) {
    userId = "anon_" + Date.now() + "_" + Math.random().toString(36).substr(2, 9)
    localStorage.setItem("anonymous-user-id", userId)
  }
  return userId
}

async function addReaction(messageId, reactionKey) {
  if (isLoading) return

  const userId = getAnonymousUserId()
  isLoading = true

  try {
    const message = messages.find((m) => m.id === messageId)
    if (message) {
      // Initialize reactions if they don't exist (for older messages)
      if (!message.reactions) {
        message.reactions = {
          love: 0,
          haha: 0,
          sad: 0,
          angry: 0,
          wow: 0,
          like: 0,
        }
      }

      // Initialize user reactions tracking if it doesn't exist
      if (!message.userReactions) {
        message.userReactions = {}
      }

      if (isAdminMode || isModeratorMode) {
        // Admin/mod can react but clamp to avoid runaway counts
        message.reactions[reactionKey] = Math.max(0, (message.reactions[reactionKey] || 0) + 1)
      } else {
        // Regular user logic - can only react once or change reaction
        const currentUserReaction = message.userReactions[userId]

        if (currentUserReaction === reactionKey) {
          // User clicked the same reaction - remove it
          message.reactions[reactionKey] = Math.max(0, (message.reactions[reactionKey] || 0) - 1)
          delete message.userReactions[userId]
        } else if (currentUserReaction) {
          // User had a different reaction - switch it
          message.reactions[currentUserReaction] = Math.max(0, (message.reactions[currentUserReaction] || 0) - 1)
          message.reactions[reactionKey] = Math.max(0, (message.reactions[reactionKey] || 0) + 1)
          message.userReactions[userId] = reactionKey
        } else {
          // User hasn't reacted yet - add new reaction
          message.reactions[reactionKey] = Math.max(0, (message.reactions[reactionKey] || 0) + 1)
          message.userReactions[userId] = reactionKey
        }
      }

      await saveMessages()
      renderMessages()
    }
  } catch (error) {
    console.error("Failed to add reaction:", error)
    alert("Failed to add reaction. Please try again.")
    await loadMessages() // Reload to restore state
  } finally {
    isLoading = false
  }
}

function getEmotionBackground(emotionColor) {
  const colorMap = {
    "#FFD700": "#4A4000", // Joy (Yellow) -> Dark yellow
    "#4169E1": "#1A2B5C", // Sadness (Blue) -> Dark blue
    "#DC143C": "#4A0A1A", // Anger (Red) -> Dark red
    "#32CD32": "#0F3D0F", // Disgust (Green) -> Dark green
    "#8A2BE2": "#2D0F47", // Fear (Purple) -> Dark purple
    "#FF8C00": "#4A2A00", // Anxiety (Orange) -> Dark orange
    "#98FB98": "#2A4A2A", // Envy (Light Green) -> Dark mint
    "#FFB6C1": "#4A2A33", // Embarrassment (Pink) -> Dark pink
    "#808080": "#2A2A2A", // Boredom (Gray) -> Dark gray
    "#40E0D0": "#0F4A47", // Nostalgia (Turquoise) -> Dark turquoise
  }

  return colorMap[emotionColor] || "#1f2937" // Default to current dark background
}

function formatTimeThenDate(isoString) {
  const d = new Date(isoString)
  const time = d.toLocaleTimeString()
  const date = d.toLocaleDateString()
  return `${time} • ${date}`
}

function autoDeleteOldMessages(messageList) {
  // Disabled auto-delete: return list unchanged
  return messageList
}

// Submit a comment for a message
async function submitComment(messageId, nickname, text) {
  if (isLoading) return
  try {
    const message = messages.find((m) => m.id === messageId)
    if (!message) return
    if (!message.comments) message.comments = []

    const newComment = {
      id: `${messageId}_c_${Date.now()}`,
      nickname,
      text,
      timestamp: new Date().toISOString(),
    }

    // Add newest comment at the end
    // Merge-safe: reload latest, mutate, save
    await loadMessages()
    const latest = messages.find((m) => m.id === messageId)
    if (!latest) return
    if (!latest.comments) latest.comments = []
    latest.comments.push(newComment)
    await saveMessages()
    renderMessages()
  } catch (error) {
    console.error("Failed to submit comment:", error)
    alert("Failed to submit comment. Please try again.")
    await loadMessages()
  }
}

// Delete a comment (admin/mod only), merge-safe
async function deleteComment(messageId, commentId) {
  try {
    await loadMessages()
    const latest = messages.find((m) => m.id === messageId)
    if (!latest || !latest.comments) return
    const beforeLen = latest.comments.length
    latest.comments = latest.comments.filter((c) => c.id !== commentId)
    if (latest.comments.length === beforeLen) return
    await saveMessages()
    renderMessages()
  } catch (error) {
    console.error("Failed to delete comment:", error)
    alert("Failed to delete comment. Please try again.")
    await loadMessages()
  }
}

async function performScheduledCleanup() {
  // Disabled cleanup to prevent unintended deletions
  return
}

function toggleMultiSelectMode() {
  isMultiSelectMode = !isMultiSelectMode
  if (!isMultiSelectMode) {
    selectedMessages.clear()
  }
  renderMessages()
}

function toggleMessageSelection(messageId) {
  if (!isAdminMode && !isModeratorMode) return // Allow both admin and moderator to select messages

  if (selectedMessages.has(messageId)) {
    selectedMessages.delete(messageId)
  } else {
    selectedMessages.add(messageId)
  }

  // Update UI
  renderMessages()
}

function selectAllMessages() {
  if (!isAdminMode && !isModeratorMode) return // Allow both admin and moderator to select all
  // Only select visible (non-deleted) messages
  const visibleMessages = messages.filter(msg => !deletedMessageIds.has(msg.id) && !msg.deleted)
  visibleMessages.forEach((message) => selectedMessages.add(message.id))
  renderMessages()
}

function deselectAllMessages() {
  if (!isAdminMode && !isModeratorMode) return // Allow both admin and moderator to deselect all
  selectedMessages.clear()
  renderMessages()
}

async function deleteSelectedMessages() {
  if ((!isAdminMode && !isModeratorMode) || isLoading || selectedMessages.size === 0) return

  if (confirm(`Are you sure you want to delete ${selectedMessages.size} selected messages?`)) {
    isLoading = true

    try {
      // Process each selected message for soft deletion
      const idsRemoved = []
      selectedMessages.forEach(messageId => {
        const messageIndex = messages.findIndex(msg => msg.id === messageId)
        if (messageIndex !== -1) {
          const message = messages[messageIndex]
          
          // Mark as deleted; keep in array
          message.deleted = true
          deletedMessageIds.add(messageId)
          deletedMessages.push({
            ...message,
            deletedAt: new Date().toISOString(),
            deletedBy: isAdminMode ? 'Admin' : 'Moderator',
            originalIndex: messageIndex
          })
          idsRemoved.push(messageId)
        }
      })
      
      selectedMessages.clear()
      isMultiSelectMode = false
      
      await saveMessages()
      await saveDeletedMessages()
      renderMessages()
      console.log("[v0] Selected messages soft deleted successfully")
    } catch (error) {
      console.error("Failed to delete selected messages:", error)
      alert("Failed to delete selected messages. Please try again.")
      await loadMessages()
    } finally {
      isLoading = false
    }
  }
}

// Secret admin access via keyboard shortcuts
function setupSecretAdminAccess() {
  // PC: Keyboard shortcuts
  const handler = (e) => {
    // Ctrl + Shift + A to enter admin mode
    if (e.ctrlKey && e.shiftKey && (e.key === "A" || e.key === "a" || e.code === "KeyA")) {
      e.preventDefault()
      console.log("[v0] Admin keyboard shortcut detected")
      showPasswordModal()
    }

    // Ctrl+Shift+X also exits admin/mod mode
    if (e.ctrlKey && e.shiftKey && (e.key === "X" || e.key === "x" || e.code === "KeyX")) {
      e.preventDefault()
      if (isAdminMode || isModeratorMode) {
        console.log("[v0] Exit admin/moderator keyboard shortcut detected (X)")
        exitAdminMode()
      }
    }

    // Ctrl+Shift+Q to open change password
    if (e.ctrlKey && e.shiftKey && (e.key === "Q" || e.key === "q" || e.code === "KeyQ")) {
      e.preventDefault()
      if (isAdminMode || isModeratorMode) {
        showChangePasswordModal()
      }
    }
  }
  // Capture on window to avoid input-level handlers blocking
  window.addEventListener("keydown", handler, true)
  document.addEventListener("keydown", handler)
}

function checkUrlForAdminAccess() {
  const currentUrl = window.location.href
  const hash = window.location.hash

  if (hash === "#admin" || currentUrl.includes("#admin")) {
    console.log("[v0] Admin URL detected via hash")
    showPasswordModal()
  }
}

function exitAdminMode() {
  isAdminMode = false
  isModeratorMode = false // Also exit moderator mode
  isMultiSelectMode = false
  selectedMessages.clear()
  renderMessages()
  toggleSetupButtonVisibility()
  console.log("Admin/Moderator mode deactivated") // Updated console message
  // Clear persisted auth
  try {
    localStorage.removeItem(AUTH_ROLE_KEY)
    localStorage.removeItem(AUTH_REMEMBER_KEY)
  } catch (_) {}
}

// Reduce auto-refresh scope and frequency; no cleanup
setInterval(async () => {
  if (!isLoading && !isTypingComment && !isAdminMode && !isModeratorMode) {
    await loadMessages()
    await retryUnsentMessages()
  }
}, 20000)

// Show gear button only for Admin (not moderators or regular users)
function toggleSetupButtonVisibility() {
  const setupBtn = document.getElementById("setupBtn")
  if (!setupBtn) return
  setupBtn.style.display = isAdminMode ? "block" : "none"
}

function showNameValidationError() {
  // Add error styling to name input
  nameInput.classList.add("input-error")

  // Remove existing error message if any
  const existingError = nameInput.parentNode.querySelector(".error-message")
  if (existingError) {
    existingError.remove()
  }

  // Create and add error message
  const errorMessage = document.createElement("div")
  errorMessage.className = "error-message"
  errorMessage.textContent = "Name is required to submit your message"

  // Insert error message after the name input
  nameInput.parentNode.insertBefore(errorMessage, nameInput.nextSibling)

  // Focus on the name input
  nameInput.focus()

  // Remove error styling after user starts typing
  const removeError = () => {
    nameInput.classList.remove("input-error")
    const errorMsg = nameInput.parentNode.querySelector(".error-message")
    if (errorMsg) {
      errorMsg.remove()
    }
    nameInput.removeEventListener("input", removeError)
  }

  nameInput.addEventListener("input", removeError)

  // Auto-remove error after 5 seconds
  setTimeout(() => {
    if (nameInput.classList.contains("input-error")) {
      removeError()
    }
  }, 5000)
}

function clearValidationErrors() {
  // Remove error styling from all inputs
  nameInput.classList.remove("input-error")

  // Remove all error messages
  const errorMessages = document.querySelectorAll(".error-message")
  errorMessages.forEach((msg) => msg.remove())
}

// Helper function to escape HTML
function escapeHtml(text) {
  const map = {
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;",
  }
  return text.replace(/[&<>"']/g, (m) => map[m])
}

function updateDeleteSelectedButtonState() {
  if (deleteSelectedBtn) {
    deleteSelectedBtn.disabled = selectedMessages.size === 0
    deleteSelectedBtn.textContent =
      selectedMessages.size > 0 ? `Delete Selected (${selectedMessages.size})` : "Delete Selected"
  }
}

// Deleted Messages Management Functions
function loadDeletedMessages() {
  try {
    const saved = localStorage.getItem("forum-deleted-messages")
    deletedMessages = saved ? JSON.parse(saved) : []
    
    // Also load deleted message IDs for filtering
    const savedIds = localStorage.getItem("forum-deleted-ids")
    if (savedIds) {
      deletedMessageIds = new Set(JSON.parse(savedIds))
    }
  } catch (error) {
    console.error("Failed to parse deleted messages:", error)
    deletedMessages = []
    deletedMessageIds = new Set()
  }
}

async function saveDeletedMessages() {
  try {
    localStorage.setItem("forum-deleted-messages", JSON.stringify(deletedMessages))
    localStorage.setItem("forum-deleted-ids", JSON.stringify([...deletedMessageIds]))
  } catch (error) {
    console.error("Failed to save deleted messages:", error)
  }
}

function openDeletedMessagesModal() {
  if (!isAdminMode && !isModeratorMode) {
    alert("You do not have permission to view deleted messages.")
    return
  }
  
  renderDeletedMessages()
  deletedMessagesModal.classList.add("show")
}

function closeDeletedMessagesModal() {
  deletedMessagesModal.classList.remove("show")
}

function renderDeletedMessages() {
  if (!deletedMessagesList) return
  
  deletedMessagesList.innerHTML = ""
  
  // Header actions (Delete All) for admin/mod
  if (isAdminMode || isModeratorMode) {
    const actionsBar = document.createElement("div")
    actionsBar.className = "deleted-actions-bar"
    actionsBar.innerHTML = `
      <button class="permanent-delete-all-btn">Delete All Permanently</button>
    `
    deletedMessagesList.appendChild(actionsBar)
  }

  if (deletedMessages.length === 0) {
    deletedMessagesList.innerHTML = '<div class="empty-deleted-state">No deleted messages found.</div>'
    return
  }
  
  deletedMessages.forEach(deletedMessage => {
    const messageElement = createDeletedMessageElement(deletedMessage)
    deletedMessagesList.appendChild(messageElement)
  })
}

function createDeletedMessageElement(deletedMessage) {
  const messageDiv = document.createElement("div")
  messageDiv.className = "deleted-message"
  messageDiv.dataset.messageId = deletedMessage.id
  
  const timeString = new Date(deletedMessage.timestamp).toLocaleString()
  const deletedTimeString = new Date(deletedMessage.deletedAt).toLocaleString()
  const displayName = escapeHtml(deletedMessage.nickname || "Anonymous")
  const safeContent = escapeHtml(deletedMessage.text || "")
  
  messageDiv.innerHTML = `
    <div class="deleted-message-header">
      <span class="deleted-message-author">${displayName}</span>
      <span class="deleted-message-time">${timeString}</span>
    </div>
    <div class="deleted-message-content">${safeContent}</div>
    <div class="deleted-message-info">
      Deleted by ${deletedMessage.deletedBy} on ${deletedTimeString}
    </div>
    <div class="deleted-message-actions">
      <button class="restore-btn" onclick="restoreMessage('${deletedMessage.id}')">Restore</button>
      <button class="permanent-delete-btn" onclick="permanentDeleteMessage('${deletedMessage.id}')">Permanent Delete</button>
    </div>
  `
  
  return messageDiv
}

async function restoreMessage(messageId) {
  if (!isAdminMode && !isModeratorMode) {
    alert("You do not have permission to restore messages.")
    return
  }
  
  const deletedIndex = deletedMessages.findIndex(msg => msg.id === messageId)
  if (deletedIndex === -1) return
  
  // Remove from deleted message IDs set
  deletedMessageIds.delete(messageId)
  
  // Remove from deleted messages array and capture the item
  const [restoredItem] = deletedMessages.splice(deletedIndex, 1)
  
  // Clear deleted flag on existing message instead of reinserting
  if (restoredItem) {
    const idx = messages.findIndex(m => m.id === messageId)
    if (idx !== -1) {
      messages[idx].deleted = false
    }
  }
  
  await saveMessages()
  await saveDeletedMessages()
  renderMessages()
  renderDeletedMessages()
  
  console.log("[v0] Message restored successfully")
}

async function permanentDeleteMessage(messageId) {
  if (!isAdminMode && !isModeratorMode) {
    alert("You do not have permission to permanently delete messages.")
    return
  }
  
  if (!confirm("Are you sure you want to permanently delete this message? This action cannot be undone.")) {
    return
  }
  
  // Remove from deleted message IDs set
  deletedMessageIds.delete(messageId)
  
  // Remove from deleted messages array
  const deletedIndex = deletedMessages.findIndex(msg => msg.id === messageId)
  if (deletedIndex !== -1) {
    deletedMessages.splice(deletedIndex, 1)
  }
  
  // Remove from main messages array (real removal)
  const messageIndex = messages.findIndex(msg => msg.id === messageId)
  if (messageIndex !== -1) {
    messages.splice(messageIndex, 1)
  }
  
  await saveMessages()
  await saveDeletedMessages()
  renderMessages()
  renderDeletedMessages()
  
  console.log("[v0] Message permanently deleted")
}

// Close modal when clicking outside
window.addEventListener("click", function(e) {
  if (e.target === deletedMessagesModal) {
    closeDeletedMessagesModal()
  }
})

// Handle Delete All permanently within deleted messages modal
if (deletedMessagesList) {
  deletedMessagesList.addEventListener("click", async (e) => {
    const target = e.target
    if (target && target.classList.contains("permanent-delete-all-btn")) {
      if (!isAdminMode && !isModeratorMode) return
      if (!confirm("Permanently delete ALL soft-deleted messages? This cannot be undone.")) return
      try {
        // Remove from deleted messages store and main messages list
        const idsToDelete = new Set(deletedMessages.map((m) => m.id))
        // Clear soft-deleted IDs
        idsToDelete.forEach((id) => deletedMessageIds.delete(id))
        // Remove from main messages
        messages = messages.filter((m) => !idsToDelete.has(m.id))
        // Clear deleted messages array
        deletedMessages = []
        await saveMessages()
        await saveDeletedMessages()
        renderMessages()
        renderDeletedMessages()
      } catch (error) {
        console.error("Failed to permanently delete all:", error)
        alert("Failed to delete all. Please try again.")
      }
    }
  })
}
