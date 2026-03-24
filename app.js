const socket = io();

const ROOM_ID = "roadtrip";

const namePopup = document.getElementById("namePopup");
const app = document.getElementById("app");
const usernameInput = document.getElementById("usernameInput");
const joinBtn = document.getElementById("joinBtn");
const welcomeText = document.getElementById("welcomeText");
const roomNameText = document.getElementById("roomNameText");
const micBtn = document.getElementById("micBtn");
const usersList = document.getElementById("usersList");
const userCount = document.getElementById("userCount");
const statusText = document.getElementById("statusText");
const statusDot = document.getElementById("statusDot");
const activityLog = document.getElementById("activityLog");

let myName = "";
let localStream = null;
let peers = {};
let users = [];
let isMicOn = false;

function addLog(text) {
  const item = document.createElement("div");
  item.className = "log-item";
  item.textContent = text;
  activityLog.prepend(item);
}

function setStatus(type, text) {
  statusText.textContent = text;
  statusDot.className = "dot";
  if (type) statusDot.classList.add(type);
}

function getInitial(name = "") {
  return name.trim().charAt(0).toUpperCase() || "?";
}

function escapeHtml(text = "") {
  const div = document.createElement("div");
  div.textContent = text;
  return div.innerHTML;
}

function updateMicButton() {
  const main = micBtn.querySelector(".mic-main");
  const sub = micBtn.querySelector(".mic-sub");

  if (isMicOn) {
    micBtn.classList.add("active");
    main.textContent = "ปิดไมค์";
    sub.textContent = "Mic On";
    setStatus("live", "ไมค์กำลังเปิด");
  } else {
    micBtn.classList.remove("active");
    main.textContent = "เปิดไมค์";
    sub.textContent = "Mic Off";
    setStatus("ready", "ไมค์ปิดอยู่");
  }
}

function renderUsers() {
  userCount.textContent = `${users.length} คน`;
  usersList.innerHTML = "";

  users.forEach((user) => {
    const item = document.createElement("div");
    item.className = "user-item";

    item.innerHTML = `
      <div class="user-left">
        <div class="avatar">${getInitial(user.name)}</div>
        <div class="user-name">${escapeHtml(user.name)}${user.id === socket.id ? " (คุณ)" : ""}</div>
      </div>
      <div class="user-state ${user.speaking ? "speaking" : "ready"}">
        ${user.speaking ? "เปิดไมค์" : "ปิดไมค์"}
      </div>
    `;

    usersList.appendChild(item);
  });
}

async function prepareAudio() {
  if (localStream) return localStream;

  localStream = await navigator.mediaDevices.getUserMedia({
    audio: {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
    },
    video: false,
  });

  localStream.getAudioTracks().forEach((track) => {
    track.enabled = false;
  });

  return localStream;
}

function createPeerConnection(targetId, isInitiator) {
  const pc = new RTCPeerConnection({
    iceServers: [
      { urls: "stun:stun.l.google.com:19302" },
      { urls: "stun:stun1.l.google.com:19302" },
    ],
  });

  peers[targetId] = pc;

  if (localStream) {
    localStream.getTracks().forEach((track) => {
      pc.addTrack(track, localStream);
    });
  }

  pc.onicecandidate = (event) => {
    if (event.candidate) {
      socket.emit("signal", {
        to: targetId,
        data: { candidate: event.candidate },
      });
    }
  };

  pc.ontrack = (event) => {
    let audio = document.getElementById(`audio-${targetId}`);
    if (!audio) {
      audio = document.createElement("audio");
      audio.id = `audio-${targetId}`;
      audio.autoplay = true;
      audio.playsInline = true;
      document.body.appendChild(audio);
    }

    if (audio.srcObject !== event.streams[0]) {
      audio.srcObject = event.streams[0];
    }
  };

  pc.onconnectionstatechange = () => {
    const state = pc.connectionState;
    if (state === "failed" || state === "closed" || state === "disconnected") {
      const audio = document.getElementById(`audio-${targetId}`);
      if (audio) audio.remove();
    }
  };

  if (isInitiator) {
    pc.onnegotiationneeded = async () => {
      try {
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);

        socket.emit("signal", {
          to: targetId,
          data: { sdp: pc.localDescription },
        });
      } catch (error) {
        console.error("Negotiation error:", error);
      }
    };
  }

  return pc;
}

async function handleSignal(fromId, data) {
  let pc = peers[fromId];

  if (!pc) {
    pc = createPeerConnection(fromId, false);
  }

  try {
    if (data.sdp) {
      await pc.setRemoteDescription(new RTCSessionDescription(data.sdp));

      if (data.sdp.type === "offer") {
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);

        socket.emit("signal", {
          to: fromId,
          data: { sdp: pc.localDescription },
        });
      }
    }

    if (data.candidate) {
      await pc.addIceCandidate(new RTCIceCandidate(data.candidate));
    }
  } catch (error) {
    console.error("Signal handle error:", error);
  }
}

async function joinRoom() {
  myName = usernameInput.value.trim();

  if (!myName) {
    alert("กรุณากรอกชื่อก่อน");
    return;
  }

  try {
    roomNameText.textContent = ROOM_ID;
    setStatus("waiting", "กำลังเตรียมไมค์...");
    await prepareAudio();

    socket.emit("join-room", {
      roomId: ROOM_ID,
      name: myName,
    });

    namePopup.classList.add("hidden");
    app.classList.remove("hidden");
    micBtn.disabled = false;
    welcomeText.textContent = `สวัสดี ${myName} พร้อมคุยกับเพื่อนร่วมทริป`;
    isMicOn = false;
    updateMicButton();
    addLog(`คุณ (${myName}) เข้าร่วมห้องแล้ว`);
  } catch (error) {
    console.error(error);
    alert("ไม่สามารถเปิดไมโครโฟนได้ กรุณาอนุญาตการใช้งานไมค์");
    setStatus("waiting", "ยังไม่พร้อม");
  }
}

function toggleMic() {
  if (!localStream) return;

  isMicOn = !isMicOn;

  localStream.getAudioTracks().forEach((track) => {
    track.enabled = isMicOn;
  });

  updateMicButton();

  socket.emit("speaking", {
    roomId: ROOM_ID,
    speaking: isMicOn,
  });

  addLog(isMicOn ? "คุณเปิดไมค์แล้ว" : "คุณปิดไมค์แล้ว");
}

function cleanupPeer(userId) {
  if (peers[userId]) {
    peers[userId].close();
    delete peers[userId];
  }

  const audio = document.getElementById(`audio-${userId}`);
  if (audio) audio.remove();
}

joinBtn.addEventListener("click", joinRoom);

usernameInput.addEventListener("keydown", (event) => {
  if (event.key === "Enter") joinRoom();
});

micBtn.addEventListener("click", toggleMic);

socket.on("room-users", (roomUsers) => {
  users = roomUsers;
  renderUsers();

  const others = roomUsers.filter((user) => user.id !== socket.id);

  others.forEach((user) => {
    if (!peers[user.id]) {
      createPeerConnection(user.id, true);
    }
  });
});

socket.on("user-joined", (user) => {
  addLog(`${user.name} เข้าร่วมห้อง`);
});

socket.on("user-left", (user) => {
  addLog(`${user.name} ออกจากห้อง`);
  cleanupPeer(user.id);
});

socket.on("signal", async ({ from, data }) => {
  await handleSignal(from, data);
});

socket.on("speaking-update", ({ userId, speaking }) => {
  users = users.map((user) =>
    user.id === userId ? { ...user, speaking } : user,
  );
  renderUsers();
});

window.addEventListener("beforeunload", () => {
  if (localStream) {
    localStream.getTracks().forEach((track) => {
      track.enabled = false;
      track.stop();
    });
  }

  Object.keys(peers).forEach(cleanupPeer);
});
