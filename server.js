const path = require("path");
const express = require("express");
const http = require("http");
const { Server } = require("socket.io");

const app = express();
const server = http.createServer(app);

const io = new Server(server, {
  cors: {
    origin: "*",
  },
});

app.use(express.static(path.join(__dirname)));

const rooms = {};

function getRoomUsers(roomId) {
  return rooms[roomId] || [];
}

io.on("connection", (socket) => {
  socket.on("join-room", ({ roomId, name }) => {
    if (!roomId || !name) return;

    socket.join(roomId);
    socket.data.roomId = roomId;
    socket.data.name = name;

    if (!rooms[roomId]) {
      rooms[roomId] = [];
    }

    const exists = rooms[roomId].some((user) => user.id === socket.id);

    if (!exists) {
      rooms[roomId].push({
        id: socket.id,
        name,
        speaking: false,
      });
    }

    io.to(roomId).emit("room-users", getRoomUsers(roomId));
    socket.to(roomId).emit("user-joined", {
      id: socket.id,
      name,
    });
  });

  socket.on("signal", ({ to, data }) => {
    if (!to || !data) return;

    io.to(to).emit("signal", {
      from: socket.id,
      data,
    });
  });

  socket.on("speaking", ({ roomId, speaking }) => {
    if (!roomId || !rooms[roomId]) return;

    rooms[roomId] = rooms[roomId].map((user) =>
      user.id === socket.id ? { ...user, speaking: !!speaking } : user,
    );

    io.to(roomId).emit("speaking-update", {
      userId: socket.id,
      speaking: !!speaking,
    });

    io.to(roomId).emit("room-users", rooms[roomId]);
  });

  socket.on("disconnect", () => {
    const roomId = socket.data.roomId;
    const name = socket.data.name;

    if (!roomId || !rooms[roomId]) return;

    rooms[roomId] = rooms[roomId].filter((user) => user.id !== socket.id);

    socket.to(roomId).emit("user-left", {
      id: socket.id,
      name,
    });

    io.to(roomId).emit("room-users", rooms[roomId]);

    if (rooms[roomId].length === 0) {
      delete rooms[roomId];
    }
  });
});

const PORT = process.env.PORT || 3000;

server.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});
