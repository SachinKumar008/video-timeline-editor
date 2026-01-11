// Global State
const state = {
  clips: [],
  timelineClips: [],
  tracks: 4,
  currentTime: 0,
  zoom: 50,
  selectedClip: null,
  isPlaying: false,
  playbackRAF: null,
  playbackStartTime: 0,
  playbackStartOffset: 0,
  previewVideo: null // FIXED: Reusable video element for playback
};

// DOM Elements
let els = {};

// Initialize
document.addEventListener('DOMContentLoaded', () => {
  els = {
    uploadScreen: document.getElementById('uploadScreen'),
    timelineScreen: document.getElementById('timelineScreen'),
    uploadZone: document.getElementById('uploadZone'),
    mediaInput: document.getElementById('mediaInput'),
    sidebarLibrary: document.getElementById('sidebarLibrary'),
    tracks: document.getElementById('tracks'),
    tracksWrapper: document.getElementById('tracksWrapper'),
    scrubber: document.getElementById('scrubber'),
    previewCanvas: document.getElementById('previewCanvas'),
    playBtn: document.getElementById('playBtn'),
    splitBtn: document.getElementById('splitBtn'),
    exportBtn: document.getElementById('exportBtn'),
    addMediaBtn: document.getElementById('addMediaBtn'),
    zoomSlider: document.getElementById('zoomSlider'),
    timeDisplay: document.getElementById('timeDisplay')
  };

  initializeEventListeners();
  renderTracks();
});

function initializeEventListeners() {
  // File Upload
  els.uploadZone.addEventListener('click', () => els.mediaInput.click());
  els.mediaInput.addEventListener('change', handleFileSelect);
  
  // Drag & Drop on upload zone
  els.uploadZone.addEventListener('dragover', handleDragOver);
  els.uploadZone.addEventListener('dragleave', handleDragLeave);
  els.uploadZone.addEventListener('drop', handleDrop);
  
  // Add Media Button
  els.addMediaBtn.addEventListener('click', () => {
    els.timelineScreen.classList.remove('active');
    els.uploadScreen.classList.add('active');
    els.addMediaBtn.style.display = 'none';
    els.exportBtn.style.display = 'none';
  });
  
  // Playback Controls
  els.playBtn.addEventListener('click', togglePlayback);
  els.splitBtn.addEventListener('click', splitClip);
  els.exportBtn.addEventListener('click', exportTimeline);
  
  // Zoom
  els.zoomSlider.addEventListener('input', (e) => {
    state.zoom = parseFloat(e.target.value);
    renderTimelineClips();
    updateScrubberPosition();
  });
  
  // Timeline Interactions
  els.tracksWrapper.addEventListener('click', handleTimelineClick);
  els.tracksWrapper.addEventListener('dragover', (e) => e.preventDefault());
  els.tracksWrapper.addEventListener('drop', handleTimelineDrop);
  
  // Prevent default drag behavior globally
  document.addEventListener('dragover', (e) => e.preventDefault());
  document.addEventListener('drop', (e) => e.preventDefault());
}

// File Handling
function handleFileSelect(e) {
  const files = Array.from(e.target.files);
  files.forEach(addClipToLibrary);
  e.target.value = '';
  checkScreenSwitch();
}

function handleDragOver(e) {
  e.preventDefault();
  e.stopPropagation();
  els.uploadZone.classList.add('drag-over');
}

function handleDragLeave(e) {
  e.preventDefault();
  els.uploadZone.classList.remove('drag-over');
}

function handleDrop(e) {
  e.preventDefault();
  e.stopPropagation();
  els.uploadZone.classList.remove('drag-over');
  
  const files = Array.from(e.dataTransfer.files).filter(f => 
    f.type.startsWith('video/') || f.type.startsWith('audio/')
  );
  
  files.forEach(addClipToLibrary);
  checkScreenSwitch();
}

function addClipToLibrary(file) {
  const blobURL = URL.createObjectURL(file);
  const isVideo = file.type.startsWith('video/');
  
  const clip = {
    id: Date.now() + Math.random(),
    name: file.name,
    blobURL,
    duration: 0,
    type: isVideo ? 'video' : 'audio'
  };
  
  state.clips.push(clip);
  
  // Load duration
  const media = document.createElement(isVideo ? 'video' : 'audio');
  media.src = blobURL;
  media.onloadedmetadata = () => {
    clip.duration = media.duration;
    renderLibrary();
  };
  
  renderLibrary();
}

function deleteClip(id) {
  const clip = state.clips.find(c => c.id === id);
  if (clip) {
    URL.revokeObjectURL(clip.blobURL);
  }
  
  state.clips = state.clips.filter(c => c.id !== id);
  state.timelineClips = state.timelineClips.filter(c => c.sourceId !== id);
  
  renderLibrary();
  renderTimelineClips();
}

function renderLibrary() {
  const html = state.clips.map(clip => `
    <div class="clip-thumb" draggable="true" data-id="${clip.id}">
      ${clip.type === 'video' ? 
        `<video src="${clip.blobURL}" muted loop></video>` :
        `<audio src="${clip.blobURL}" controls style="width:100%;height:80px;"></audio>`
      }
      <p title="${clip.name}">${clip.name}</p>
      <p style="color:#667eea;font-size:0.7rem;">${clip.duration > 0 ? clip.duration.toFixed(1) + 's' : 'Loading...'}</p>
      <button onclick="deleteClip(${clip.id})">Delete</button>
    </div>
  `).join('');
  
  els.sidebarLibrary.innerHTML = html;
  
  // Add drag handlers
  document.querySelectorAll('.clip-thumb').forEach(el => {
    el.addEventListener('dragstart', handleLibraryDragStart);
  });
  
  // Auto-play video thumbnails
  document.querySelectorAll('.clip-thumb video').forEach(v => {
    v.play().catch(() => {});
  });
}

function checkScreenSwitch() {
  if (state.clips.length > 0) {
    els.uploadScreen.classList.remove('active');
    els.timelineScreen.classList.add('active');
    els.addMediaBtn.style.display = 'block';
    els.exportBtn.style.display = 'block';
  }
}

// Timeline Rendering
function renderTracks() {
  const html = Array.from({length: state.tracks}, (_, i) => `
    <div class="track" data-track="${i}">
      <div class="track-label">Track ${i + 1}</div>
    </div>
  `).join('');
  
  els.tracks.innerHTML = html;
  
  // FIXED: Ensure tracks container has proper height for all tracks
  els.tracks.style.height = `${state.tracks * 80}px`;
  
  renderTimelineClips();
}

function renderTimelineClips() {
  // Remove existing clips
  document.querySelectorAll('.clip').forEach(el => el.remove());
  
  const pps = state.zoom;
  const trackLabelWidth = 100;
  
  state.timelineClips.forEach(clip => {
    const clipEl = document.createElement('div');
    clipEl.className = 'clip';
    if (state.selectedClip === clip.id) clipEl.classList.add('selected');
    
    clipEl.dataset.id = clip.id;
    clipEl.style.left = `${trackLabelWidth + clip.start * pps}px`;
    clipEl.style.width = `${Math.max((clip.end - clip.start) * pps, 40)}px`;
    
    clipEl.innerHTML = `
      <div class="trim-handle trim-left" data-handle="start"></div>
      <span>${clip.name}</span>
      <div class="trim-handle trim-right" data-handle="end"></div>
    `;
    
    const track = els.tracks.querySelector(`[data-track="${clip.track}"]`);
    if (track) track.appendChild(clipEl);
    
    // Click to select (not on handles)
    clipEl.addEventListener('mousedown', (e) => {
      if (e.target.classList.contains('trim-handle')) {
        handleTrimStart(e);
      } else {
        selectClip(clip.id);
        handleClipDrag(e, clip);
      }
    });
  });
  
  // FIXED: Update timeline width based on clips
  const maxEnd = Math.max(...state.timelineClips.map(c => c.end), 10);
  const minWidth = Math.max(els.tracksWrapper.clientWidth, maxEnd * pps + trackLabelWidth + 200);
  els.tracks.style.width = `${minWidth}px`;
}

function selectClip(id) {
  state.selectedClip = id;
  els.splitBtn.disabled = false;
  renderTimelineClips();
}

// Drag & Drop from Library to Timeline
function handleLibraryDragStart(e) {
  e.dataTransfer.setData('clipId', e.currentTarget.dataset.id);
  e.dataTransfer.effectAllowed = 'copy';
}

function handleTimelineDrop(e) {
  e.preventDefault();
  const clipId = parseFloat(e.dataTransfer.getData('clipId'));
  const sourceClip = state.clips.find(c => c.id === clipId);
  
  if (!sourceClip || sourceClip.duration === 0) {
    alert('Please wait for the clip to load completely');
    return;
  }
  
  const rect = els.tracksWrapper.getBoundingClientRect();
  const trackIndex = Math.floor((e.clientY - rect.top + els.tracksWrapper.scrollTop) / 80);
  const scrollLeft = els.tracksWrapper.scrollLeft;
  const time = Math.max(0, (e.clientX - rect.left + scrollLeft - 100) / state.zoom);
  
  // Find next available position on this track
  let finalStart = time;
  const tracksOnSameRow = state.timelineClips.filter(c => c.track === Math.min(trackIndex, state.tracks - 1));
  
  // Sort by start time and find first gap
  tracksOnSameRow.sort((a, b) => a.start - b.start);
  for (let i = 0; i < tracksOnSameRow.length; i++) {
    const existing = tracksOnSameRow[i];
    if (finalStart + sourceClip.duration <= existing.start) {
      break;
    }
    finalStart = Math.max(finalStart, existing.end + 0.1);
  }
  
  const timelineClip = {
    id: Date.now() + Math.random(),
    sourceId: sourceClip.id,
    name: sourceClip.name,
    blobURL: sourceClip.blobURL,
    type: sourceClip.type,
    duration: sourceClip.duration,
    track: Math.min(trackIndex, state.tracks - 1),
    start: finalStart,
    end: finalStart + sourceClip.duration,
    trimStart: 0,
    trimEnd: sourceClip.duration
  };
  
  state.timelineClips.push(timelineClip);
  renderTimelineClips();
}

// Clip Dragging on Timeline
let dragState = null;

function handleClipDrag(e, clip) {
  const startX = e.clientX;
  const startTime = clip.start;
  const duration = clip.end - clip.start;
  
  dragState = { type: 'move', clip, startX, startTime, duration };
  
  const onMove = (e) => {
    if (!dragState || dragState.type !== 'move') return;
    const deltaX = e.clientX - dragState.startX;
    const deltaTime = deltaX / state.zoom;
    const newStart = Math.max(0, dragState.startTime + deltaTime);
    
    dragState.clip.start = newStart;
    dragState.clip.end = newStart + dragState.duration;
    renderTimelineClips();
  };
  
  const onUp = () => {
    dragState = null;
    document.removeEventListener('mousemove', onMove);
    document.removeEventListener('mouseup', onUp);
  };
  
  document.addEventListener('mousemove', onMove);
  document.addEventListener('mouseup', onUp);
}

// Trimming
function handleTrimStart(e) {
  e.stopPropagation();
  
  const handle = e.target.dataset.handle;
  const clipEl = e.target.closest('.clip');
  const clipId = parseFloat(clipEl.dataset.id);
  const clip = state.timelineClips.find(c => c.id === clipId);
  
  if (!clip) return;
  
  selectClip(clipId);
  
  const startX = e.clientX;
  const startValue = clip[handle];
  const startTrimStart = clip.trimStart;
  const startTrimEnd = clip.trimEnd;
  
  dragState = { type: 'trim', clip, handle, startX, startValue, startTrimStart, startTrimEnd };
  
  const onMove = (e) => {
    if (!dragState || dragState.type !== 'trim') return;
    
    const deltaX = e.clientX - dragState.startX;
    const deltaTime = deltaX / state.zoom;
    
    if (dragState.handle === 'start') {
      const newStart = dragState.startValue + deltaTime;
      const maxStart = dragState.clip.end - 0.1;
      dragState.clip.start = Math.max(0, Math.min(newStart, maxStart));
      
      const trimDelta = dragState.clip.start - dragState.startValue;
      dragState.clip.trimStart = Math.max(0, Math.min(dragState.clip.duration - 0.1, dragState.startTrimStart + trimDelta));
    } else {
      const newEnd = dragState.startValue + deltaTime;
      const minEnd = dragState.clip.start + 0.1;
      dragState.clip.end = Math.max(minEnd, newEnd);
      
      const trimDelta = dragState.clip.end - dragState.startValue;
      dragState.clip.trimEnd = Math.max(0.1, Math.min(dragState.clip.duration, dragState.startTrimEnd + trimDelta));
    }
    
    renderTimelineClips();
  };
  
  const onUp = () => {
    dragState = null;
    document.removeEventListener('mousemove', onMove);
    document.removeEventListener('mouseup', onUp);
  };
  
  document.addEventListener('mousemove', onMove);
  document.addEventListener('mouseup', onUp);
}

// Timeline Click (Scrubbing)
function handleTimelineClick(e) {
  if (e.target.closest('.clip') || e.target.closest('.track-label')) return;
  
  const rect = els.tracksWrapper.getBoundingClientRect();
  const scrollLeft = els.tracksWrapper.scrollLeft;
  const time = Math.max(0, (e.clientX - rect.left + scrollLeft - 100) / state.zoom);
  
  state.currentTime = time;
  updateScrubberPosition();
  renderPreviewFrame();
}

function updateScrubberPosition() {
  els.scrubber.style.left = `${100 + state.currentTime * state.zoom}px`;
  updateTimeDisplay();
}

function updateTimeDisplay() {
  const current = formatTime(state.currentTime);
  const total = formatTime(getTimelineDuration());
  els.timeDisplay.textContent = `${current} / ${total}`;
}

function formatTime(seconds) {
  const mins = Math.floor(seconds / 60);
  const secs = (seconds % 60).toFixed(1);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(4, '0')}`;
}

function getTimelineDuration() {
  if (state.timelineClips.length === 0) return 0;
  return Math.max(...state.timelineClips.map(c => c.end));
}

// Preview Rendering - FIXED
function renderPreviewFrame() {
  const ctx = els.previewCanvas.getContext('2d');
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, 640, 360);
  
  const activeClips = state.timelineClips
    .filter(c => c.start <= state.currentTime && c.end >= state.currentTime)
    .sort((a, b) => a.track - b.track);
  
  if (activeClips.length === 0) {
    ctx.fillStyle = '#667eea';
    ctx.font = '20px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('No clip at current time', 320, 180);
    
    // Clean up preview video if exists
    if (state.previewVideo) {
      state.previewVideo.pause();
      state.previewVideo = null;
    }
    return;
  }
  
  const topClip = activeClips[0];
  if (topClip.type === 'video') {
    // FIXED: Create or reuse video element
    if (!state.previewVideo || state.previewVideo.src !== topClip.blobURL) {
      if (state.previewVideo) {
        state.previewVideo.pause();
      }
      state.previewVideo = document.createElement('video');
      state.previewVideo.src = topClip.blobURL;
      state.previewVideo.muted = true;
    }
    
    const clipTime = (state.currentTime - topClip.start) + topClip.trimStart;
    const targetTime = Math.min(Math.max(clipTime, 0), topClip.duration);
    
    // Set the video time and draw when ready
    if (Math.abs(state.previewVideo.currentTime - targetTime) > 0.1) {
      state.previewVideo.currentTime = targetTime;
    }
    
    // Always try to draw the current frame
    if (state.previewVideo.readyState >= 2) {
      ctx.drawImage(state.previewVideo, 0, 0, 640, 360);
    }
  } else {
    ctx.fillStyle = '#667eea';
    ctx.font = '24px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('🎵 Audio Track', 320, 180);
    ctx.font = '16px sans-serif';
    ctx.fillStyle = '#9ca3af';
    ctx.fillText(topClip.name, 320, 210);
    
    // Clean up preview video if exists
    if (state.previewVideo) {
      state.previewVideo.pause();
      state.previewVideo = null;
    }
  }
}

// Playback - FIXED
function togglePlayback() {
  if (state.isPlaying) {
    stopPlayback();
  } else {
    startPlayback();
  }
}

function startPlayback() {
  state.isPlaying = true;
  state.playbackStartTime = performance.now();
  state.playbackStartOffset = state.currentTime;
  els.playBtn.textContent = '⏸ Pause';
  
  // FIXED: Start video playback if there's a video clip
  const activeClips = state.timelineClips
    .filter(c => c.start <= state.currentTime && c.end >= state.currentTime && c.type === 'video')
    .sort((a, b) => a.track - b.track);
  
  if (activeClips.length > 0 && state.previewVideo) {
    state.previewVideo.play().catch(err => console.log('Play error:', err));
  }
  
  const animate = (timestamp) => {
    if (!state.isPlaying) return;
    
    const elapsed = (timestamp - state.playbackStartTime) / 1000;
    state.currentTime = state.playbackStartOffset + elapsed;
    
    const duration = getTimelineDuration();
    if (state.currentTime >= duration) {
      state.currentTime = duration;
      stopPlayback();
      return;
    }
    
    updateScrubberPosition();
    
    // FIXED: Sync video playback
    const currentActiveClips = state.timelineClips
      .filter(c => c.start <= state.currentTime && c.end >= state.currentTime && c.type === 'video')
      .sort((a, b) => a.track - b.track);
    
    if (currentActiveClips.length > 0) {
      const topClip = currentActiveClips[0];
      
      // Create new video if clip changed
      if (!state.previewVideo || state.previewVideo.src !== topClip.blobURL) {
        if (state.previewVideo) {
          state.previewVideo.pause();
        }
        state.previewVideo = document.createElement('video');
        state.previewVideo.src = topClip.blobURL;
        state.previewVideo.muted = true;
        
        const clipTime = (state.currentTime - topClip.start) + topClip.trimStart;
        state.previewVideo.currentTime = Math.min(Math.max(clipTime, 0), topClip.duration);
        state.previewVideo.play().catch(err => console.log('Play error:', err));
      } else {
        // Ensure video is playing
        if (state.previewVideo.paused) {
          state.previewVideo.play().catch(err => console.log('Play error:', err));
        }
      }
      
      // Draw current frame
      const ctx = els.previewCanvas.getContext('2d');
      if (state.previewVideo.readyState >= 2) {
        ctx.fillStyle = '#000';
        ctx.fillRect(0, 0, 640, 360);
        ctx.drawImage(state.previewVideo, 0, 0, 640, 360);
      }
    } else {
      // No video clip, render static frame
      renderPreviewFrame();
    }
    
    state.playbackRAF = requestAnimationFrame(animate);
  };
  
  state.playbackRAF = requestAnimationFrame(animate);
}

function stopPlayback() {
  state.isPlaying = false;
  els.playBtn.textContent = '▶ Play';
  
  // FIXED: Pause video playback
  if (state.previewVideo) {
    state.previewVideo.pause();
  }
  
  if (state.playbackRAF) {
    cancelAnimationFrame(state.playbackRAF);
    state.playbackRAF = null;
  }
  
  // Render the final frame
  renderPreviewFrame();
}

// Split Clip
function splitClip() {
  if (!state.selectedClip) return;
  
  const clip = state.timelineClips.find(c => c.id === state.selectedClip);
  if (!clip) return;
  
  if (state.currentTime <= clip.start || state.currentTime >= clip.end) {
    alert('Move scrubber within the selected clip to split');
    return;
  }
  
  const splitPoint = state.currentTime;
  const originalEnd = clip.end;
  const originalTrimEnd = clip.trimEnd;
  
  // Calculate trim for first part
  const firstPartDuration = splitPoint - clip.start;
  clip.end = splitPoint;
  clip.trimEnd = clip.trimStart + firstPartDuration;
  
  // Create second part
  const newClip = {
    id: Date.now() + Math.random(),
    sourceId: clip.sourceId,
    name: clip.name + ' (Split)',
    blobURL: clip.blobURL,
    type: clip.type,
    duration: clip.duration,
    track: clip.track,
    start: splitPoint,
    end: originalEnd,
    trimStart: clip.trimEnd,
    trimEnd: originalTrimEnd
  };
  
  state.timelineClips.push(newClip);
  renderTimelineClips();
}

// Export Timeline
function exportTimeline() {
  if (state.timelineClips.length === 0) {
    alert('Add clips to the timeline first!');
    return;
  }
  
  const duration = getTimelineDuration();
  if (duration === 0) {
    alert('Timeline is empty!');
    return;
  }
  
  els.exportBtn.textContent = 'Exporting...';
  els.exportBtn.disabled = true;
  
  const canvas = document.createElement('canvas');
  canvas.width = 640;
  canvas.height = 360;
  const ctx = canvas.getContext('2d');
  
  const canvasStream = canvas.captureStream(30);
  
  const recorder = new MediaRecorder(canvasStream, {
    mimeType: 'video/webm;codecs=vp9',
    videoBitsPerSecond: 2500000
  });
  
  const chunks = [];
  recorder.ondataavailable = (e) => {
    if (e.data.size > 0) chunks.push(e.data);
  };
  
  recorder.onstop = () => {
    const blob = new Blob(chunks, { type: 'video/webm' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `mini-premiere-export-${Date.now()}.webm`;
    a.click();
    
    URL.revokeObjectURL(url);
    els.exportBtn.textContent = 'Export Video';
    els.exportBtn.disabled = false;
    
    alert('Export complete! Video downloaded as WebM (playable in browsers and VLC)');
  };
  
  recorder.start();
  
  let exportTime = 0;
  const fps = 30;
  const frameTime = 1 / fps;
  
  const renderExportFrame = () => {
    if (exportTime >= duration) {
      recorder.stop();
      return;
    }
    
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, 640, 360);
    
    const activeClip = state.timelineClips
      .filter(c => c.type === 'video' && c.start <= exportTime && c.end >= exportTime)
      .sort((a, b) => a.track - b.track)[0];
    
    if (activeClip) {
      const video = document.createElement('video');
      video.src = activeClip.blobURL;
      video.muted = true;
      const clipTime = (exportTime - activeClip.start) + activeClip.trimStart;
      video.currentTime = Math.min(Math.max(clipTime, 0), activeClip.duration);
      
      video.addEventListener('seeked', () => {
        ctx.drawImage(video, 0, 0, 640, 360);
        exportTime += frameTime;
        setTimeout(renderExportFrame, 1000 / fps);
      }, { once: true });
    } else {
      ctx.fillStyle = '#1a1a1a';
      ctx.fillRect(0, 0, 640, 360);
      exportTime += frameTime;
      setTimeout(renderExportFrame, 1000 / fps);
    }
  };
  
  renderExportFrame();
}

// Make functions global for inline onclick
window.deleteClip = deleteClip;