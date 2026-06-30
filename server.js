const express = require('express');
const http = require('http');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: "*" } });

app.use(express.static(__dirname));

// ===== قاعدة البيانات =====
const users = {};
const onlineUsers = {};
const privateChats = {};
const statuses = {};

io.on('connection', (socket) => {
    console.log('🟢 مستخدم متصل:', socket.id);

    // ===== تسجيل الدخول =====
    socket.on('login', (data) => {
        const { username, password, avatar, phone } = data;
        
        if (!users[username]) {
            users[username] = { 
                password: password, 
                status: 'متصل',
                avatar: avatar || '👤',
                phone: phone || 'غير معروف'
            };
            console.log(`✅ حساب جديد: ${username} (${phone})`);
        } else if (users[username].password !== password) {
            socket.emit('login_error', '❌ كلمة المرور خطأ');
            return;
        }

        onlineUsers[socket.id] = username;
        users[username].status = 'متصل';
        
        // إرسال بيانات المستخدم والمتصلين
        socket.emit('login_success', {
            username: username,
            users: users,
            online: Object.keys(onlineUsers).map(id => onlineUsers[id]),
            statuses: statuses,
            privateChats: privateChats
        });

        io.emit('user_joined', username);
        io.emit('update_online', Object.keys(onlineUsers).map(id => onlineUsers[id]));
    });

    // ===== الانضمام للغرفة الجماعية =====
    socket.on('join_group', (group_id) => {
        socket.join(group_id);
        console.log(`📌 ${onlineUsers[socket.id] || 'مجهول'} انضم للمجموعة: ${group_id}`);
    });

    // ===== إرسال رسالة جماعية =====
    socket.on('send_message', (data) => {
        const username = onlineUsers[socket.id] || 'مجهول';
        io.to(data.group_id).emit('receive_message', {
            sender: username,
            text: data.text,
            avatar: users[username]?.avatar || '👤',
            time: new Date().toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' })
        });
    });

    // ===== إرسال رسالة خاصة =====
    socket.on('private_message', (data) => {
        const { to, text } = data;
        const from = onlineUsers[socket.id];
        if (!from) return;
        
        const chatId = [from, to].sort().join('-');
        if (!privateChats[chatId]) privateChats[chatId] = [];
        
        const message = {
            from: from,
            to: to,
            text: text,
            time: new Date().toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' })
        };
        privateChats[chatId].push(message);
        
        // إرسال للمستقبل إذا كان متصلاً
        const toSocketId = Object.keys(onlineUsers).find(id => onlineUsers[id] === to);
        if (toSocketId) {
            io.to(toSocketId).emit('private_message', { from, text, time: message.time });
        }
        socket.emit('private_message_sent', { to, text, time: message.time });
    });

    // ===== إضافة ستوري (حالة) =====
    socket.on('add_status', (data) => {
        const { text, image } = data;
        const username = onlineUsers[socket.id];
        if (!username) return;
        
        statuses[username] = {
            text: text || '',
            image: image || '',
            time: new Date().toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' }),
            expires: new Date(Date.now() + 24 * 60 * 60 * 1000) // 24 ساعة
        };
        io.emit('new_status', { username, ...statuses[username] });
        console.log(`📸 ${username} أضاف حالة جديدة`);
    });

    // ===== طلب كل الحالات =====
    socket.on('get_statuses', () => {
        const now = new Date();
        const validStatuses = {};
        Object.keys(statuses).forEach(username => {
            if (new Date(statuses[username].expires) > now) {
                validStatuses[username] = statuses[username];
            }
        });
        socket.emit('statuses_list', validStatuses);
    });

    // ===== تحديث الصورة =====
    socket.on('update_avatar', (avatar) => {
        const username = onlineUsers[socket.id];
        if (username && users[username]) {
            users[username].avatar = avatar;
            io.emit('user_updated', { username, avatar });
        }
    });

    // ===== قطع الاتصال =====
    socket.on('disconnect', () => {
        const username = onlineUsers[socket.id];
        if (username) {
            users[username].status = 'غير متصل';
            delete onlineUsers[socket.id];
            io.emit('user_left', username);
            io.emit('update_online', Object.keys(onlineUsers).map(id => onlineUsers[id]));
            console.log(`🔴 ${username} انقطع`);
        }
    });
});

// ===== تشغيل السيرفر =====
const PORT = 3000;
server.listen(PORT, () => {
    console.log(`🚀 سيرفر BytePaw شغال على البورت ${PORT}`);
});