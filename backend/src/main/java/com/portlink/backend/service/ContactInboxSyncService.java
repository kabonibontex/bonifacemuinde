package com.portlink.backend.service;

import com.portlink.backend.util.TimeUtil;
import com.portlink.backend.model.ContactMessage;
import com.portlink.backend.util.TimeUtil;
import com.portlink.backend.repository.ContactMessageRepository;
import com.portlink.backend.util.TimeUtil;
import jakarta.mail.BodyPart;
import com.portlink.backend.util.TimeUtil;
import jakarta.mail.Folder;
import com.portlink.backend.util.TimeUtil;
import jakarta.mail.Flags;
import com.portlink.backend.util.TimeUtil;
import jakarta.mail.Message;
import com.portlink.backend.util.TimeUtil;
import jakarta.mail.Multipart;
import com.portlink.backend.util.TimeUtil;
import jakarta.mail.Session;
import com.portlink.backend.util.TimeUtil;
import jakarta.mail.Store;
import com.portlink.backend.util.TimeUtil;
import jakarta.mail.internet.InternetAddress;
import com.portlink.backend.util.TimeUtil;
import lombok.RequiredArgsConstructor;
import com.portlink.backend.util.TimeUtil;
import org.springframework.beans.factory.annotation.Value;
import com.portlink.backend.util.TimeUtil;
import org.springframework.stereotype.Service;

import com.portlink.backend.util.TimeUtil;
import java.nio.charset.StandardCharsets;
import com.portlink.backend.util.TimeUtil;
import java.security.MessageDigest;
import com.portlink.backend.util.TimeUtil;
import java.time.LocalDateTime;
import com.portlink.backend.util.TimeUtil;
import java.time.ZoneId;
import com.portlink.backend.util.TimeUtil;
import java.util.Date;
import com.portlink.backend.util.TimeUtil;
import java.util.Properties;
import com.portlink.backend.util.TimeUtil;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class ContactInboxSyncService {

    private final ContactMessageRepository contactMessageRepository;

    @Value("${contact.inbox.enabled:true}")
    private boolean inboxSyncEnabled;

    @Value("${contact.inbox.host:imap.gmail.com}")
    private String inboxHost;

    @Value("${contact.inbox.port:993}")
    private int inboxPort;

    @Value("${contact.inbox.folder:INBOX}")
    private String inboxFolder;

    @Value("${spring.mail.username:}")
    private String inboxUsername;

    @Value("${spring.mail.password:}")
    private String inboxPassword;

    public int syncInboxEmails() {
        if (!inboxSyncEnabled) {
            return 0;
        }
        if (inboxUsername == null || inboxUsername.isBlank() || inboxPassword == null || inboxPassword.isBlank()) {
            return 0;
        }

        Folder folder = null;
        Store store = null;
        int imported = 0;
        try {
            Properties props = new Properties();
            props.put("mail.store.protocol", "imaps");
            props.put("mail.imaps.host", inboxHost);
            props.put("mail.imaps.port", String.valueOf(inboxPort));
            props.put("mail.imaps.ssl.enable", "true");
            props.put("mail.imaps.ssl.trust", inboxHost);
            props.put("mail.imaps.connectiontimeout", "10000");
            props.put("mail.imaps.timeout", "10000");
            props.put("mail.imaps.writetimeout", "10000");

            Session session = Session.getInstance(props);
            store = session.getStore("imaps");
            store.connect(inboxHost, inboxPort, inboxUsername, inboxPassword);
            folder = store.getFolder(inboxFolder);
            folder.open(Folder.READ_ONLY);

            Message[] messages = folder.getMessages();
            int total = messages.length;
            int fromIndex = Math.max(1, total - 200 + 1);
            for (int i = fromIndex; i <= total; i++) {
                Message msg = messages[i - 1];
                String externalMessageId = readMessageId(msg);
                if (externalMessageId.isBlank()) {
                    externalMessageId = fallbackExternalId(msg);
                }
                if (contactMessageRepository.findByExternalMessageId(externalMessageId) != null) {
                    continue;
                }

                InternetAddress sender = resolveSender(msg);
                String senderEmail = sender != null ? safe(sender.getAddress()) : "";
                String senderName = sender != null ? safe(sender.getPersonal()) : "";
                if (senderName.isBlank()) {
                    senderName = senderEmail.isBlank() ? "Unknown Sender" : senderEmail;
                }

                String subject = safe(msg.getSubject());
                String body = extractText(msg).trim();
                if (body.isBlank()) {
                    body = "(no message body)";
                }

                ContactMessage contactMessage = new ContactMessage();
                contactMessage.setMessageId("INB-" + UUID.randomUUID().toString().substring(0, 8).toUpperCase());
                contactMessage.setExternalMessageId(externalMessageId);
                contactMessage.setSource("INBOX");
                contactMessage.setName(senderName);
                contactMessage.setEmail(senderEmail);
                contactMessage.setSubject(subject);
                contactMessage.setMessage(body);
                contactMessage.setReplied(false);
                contactMessage.setCreatedAt(resolveDate(msg.getReceivedDate(), msg.getSentDate()));

                contactMessageRepository.save(contactMessage);
                imported++;
            }
        } catch (Exception ignored) {
            return imported;
        } finally {
            try {
                if (folder != null && folder.isOpen()) {
                    folder.close(false);
                }
            } catch (Exception ignored) {
            }
            try {
                if (store != null && store.isConnected()) {
                    store.close();
                }
            } catch (Exception ignored) {
            }
        }
        return imported;
    }

    public boolean deleteInboxEmailByExternalMessageId(String externalMessageId) {
        if (!inboxSyncEnabled) {
            return false;
        }
        if (externalMessageId == null || externalMessageId.isBlank()) {
            return false;
        }
        if (inboxUsername == null || inboxUsername.isBlank() || inboxPassword == null || inboxPassword.isBlank()) {
            return false;
        }

        Folder folder = null;
        Store store = null;
        try {
            Properties props = new Properties();
            props.put("mail.store.protocol", "imaps");
            props.put("mail.imaps.host", inboxHost);
            props.put("mail.imaps.port", String.valueOf(inboxPort));
            props.put("mail.imaps.ssl.enable", "true");
            props.put("mail.imaps.ssl.trust", inboxHost);

            Session session = Session.getInstance(props);
            store = session.getStore("imaps");
            store.connect(inboxHost, inboxPort, inboxUsername, inboxPassword);
            folder = store.getFolder(inboxFolder);
            folder.open(Folder.READ_WRITE);

            Message[] messages = folder.getMessages();
            String target = externalMessageId.trim();
            for (Message msg : messages) {
                String current = readMessageId(msg);
                if (current.equals(target)) {
                    msg.setFlag(Flags.Flag.DELETED, true);
                    folder.close(true);
                    folder = null;
                    return true;
                }
            }
            return false;
        } catch (Exception ignored) {
            return false;
        } finally {
            try {
                if (folder != null && folder.isOpen()) {
                    folder.close(false);
                }
            } catch (Exception ignored) {
            }
            try {
                if (store != null && store.isConnected()) {
                    store.close();
                }
            } catch (Exception ignored) {
            }
        }
    }

    private InternetAddress resolveSender(Message msg) throws Exception {
        if (msg.getFrom() == null || msg.getFrom().length == 0) {
            return null;
        }
        if (msg.getFrom()[0] instanceof InternetAddress internetAddress) {
            return internetAddress;
        }
        return new InternetAddress(String.valueOf(msg.getFrom()[0]));
    }

    private String readMessageId(Message msg) {
        try {
            String[] headers = msg.getHeader("Message-ID");
            if (headers != null && headers.length > 0) {
                return safe(headers[0]);
            }
        } catch (Exception ignored) {
        }
        return "";
    }

    private String fallbackExternalId(Message msg) {
        try {
            InternetAddress sender = resolveSender(msg);
            String senderEmail = sender != null ? safe(sender.getAddress()) : "";
            String seed = senderEmail + "|" + safe(msg.getSubject()) + "|" + resolveDate(msg.getReceivedDate(), msg.getSentDate());
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            byte[] hash = digest.digest(seed.getBytes(StandardCharsets.UTF_8));
            StringBuilder sb = new StringBuilder("AUTO-");
            for (int i = 0; i < 12 && i < hash.length; i++) {
                sb.append(String.format("%02x", hash[i]));
            }
            return sb.toString();
        } catch (Exception ex) {
            return "AUTO-" + UUID.randomUUID();
        }
    }

    private String extractText(Message msg) throws Exception {
        if (msg.isMimeType("text/plain")) {
            return safe((String) msg.getContent());
        }
        if (msg.isMimeType("text/html")) {
            String html = safe((String) msg.getContent());
            return html.replaceAll("<[^>]+>", " ").replaceAll("\\s+", " ").trim();
        }
        if (msg.isMimeType("multipart/*")) {
            return extractMultipartText((Multipart) msg.getContent());
        }
        return "";
    }

    private String extractMultipartText(Multipart multipart) throws Exception {
        StringBuilder text = new StringBuilder();
        for (int i = 0; i < multipart.getCount(); i++) {
            BodyPart part = multipart.getBodyPart(i);
            if (part.isMimeType("text/plain")) {
                text.append(safe((String) part.getContent())).append("\n");
            } else if (part.isMimeType("text/html") && text.length() == 0) {
                String html = safe((String) part.getContent());
                text.append(html.replaceAll("<[^>]+>", " ").replaceAll("\\s+", " ").trim()).append("\n");
            } else if (part.isMimeType("multipart/*")) {
                text.append(extractMultipartText((Multipart) part.getContent())).append("\n");
            }
        }
        return text.toString().trim();
    }

    private LocalDateTime resolveDate(Date received, Date sent) {
        Date base = received != null ? received : sent;
        if (base == null) {
            return TimeUtil.now();
        }
        return LocalDateTime.ofInstant(base.toInstant(), ZoneId.systemDefault());
    }

    private String safe(String value) {
        return value == null ? "" : value.trim();
    }
}


