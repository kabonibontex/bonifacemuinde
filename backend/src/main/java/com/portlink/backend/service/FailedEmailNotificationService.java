package com.portlink.backend.service;

import com.portlink.backend.util.TimeUtil;
import com.portlink.backend.model.EmailNotificationStatus;
import com.portlink.backend.util.TimeUtil;
import com.portlink.backend.model.FailedEmailNotification;
import com.portlink.backend.util.TimeUtil;
import com.portlink.backend.repository.FailedEmailNotificationRepository;
import com.portlink.backend.util.TimeUtil;
import com.portlink.backend.repository.ContactMessageRepository;
import com.portlink.backend.util.TimeUtil;
import com.portlink.backend.model.ContactMessage;
import com.portlink.backend.util.TimeUtil;
import lombok.RequiredArgsConstructor;
import com.portlink.backend.util.TimeUtil;
import org.springframework.beans.factory.annotation.Value;
import com.portlink.backend.util.TimeUtil;
import org.springframework.mail.SimpleMailMessage;
import com.portlink.backend.util.TimeUtil;
import org.springframework.mail.javamail.JavaMailSender;
import com.portlink.backend.util.TimeUtil;
import org.springframework.stereotype.Service;

import com.portlink.backend.util.TimeUtil;
import java.time.LocalDateTime;
import com.portlink.backend.util.TimeUtil;
import java.util.List;

@Service
@RequiredArgsConstructor
public class FailedEmailNotificationService {

    private final FailedEmailNotificationRepository repository;
    private final JavaMailSender mailSender;
    private final ContactMessageRepository contactMessageRepository;

    @Value("${spring.mail.username:}")
    private String senderEmail;

    public FailedEmailNotification queueFailedNotification(String channel,
                                                           String toEmail,
                                                           String subject,
                                                           String body,
                                                           String replyToEmail,
                                                           String shipmentId,
                                                           String driverId,
                                                           String customerId,
                                                           String errorMessage) {
        String normalizedChannel = safe(channel);
        String normalizedTo = safe(toEmail);
        String normalizedSubject = safe(subject);
        String normalizedShipmentId = safe(shipmentId);
        String normalizedDriverId = safe(driverId);
        String normalizedCustomerId = safe(customerId);
        String dedupeKey = buildDedupeKey(
                normalizedChannel,
                normalizedTo,
                normalizedSubject,
                normalizedShipmentId,
                normalizedDriverId,
                normalizedCustomerId
        );

        FailedEmailNotification existing = repository.findByDedupeKey(dedupeKey).orElse(null);
        if (existing != null) {
            existing.setStatus(EmailNotificationStatus.FAILED);
            existing.setLastError(safe(errorMessage));
            existing.setLastTriedAt(TimeUtil.now());
            existing.setRetryCount(Math.max(0, existing.getRetryCount()) + 1);
            existing.setUpdatedAt(TimeUtil.now());
            return repository.save(existing);
        }

        FailedEmailNotification item = FailedEmailNotification.create(
                normalizedChannel,
                normalizedTo,
                normalizedSubject,
                safe(body),
                safe(replyToEmail),
                normalizedShipmentId,
                normalizedDriverId,
                normalizedCustomerId,
                safe(errorMessage),
                dedupeKey
        );
        return repository.save(item);
    }

    public List<FailedEmailNotification> getAllNotifications() {
        return repository.findAllByOrderByCreatedAtDesc();
    }

    public FailedEmailNotification resendNotification(String notificationId) {
        FailedEmailNotification item = repository.findByNotificationId(notificationId)
                .orElseThrow(() -> new IllegalStateException("Notification not found"));
        return resend(item);
    }

    public int resendPendingNotifications() {
        List<FailedEmailNotification> pending = repository.findByStatusOrderByCreatedAtDesc(EmailNotificationStatus.PENDING);
        int sentCount = 0;
        for (FailedEmailNotification item : pending) {
            FailedEmailNotification updated = resend(item);
            if (updated.getStatus() == EmailNotificationStatus.SENT) {
                sentCount++;
            }
        }
        return sentCount;
    }

    public void deleteNotification(String notificationId) {
        FailedEmailNotification item = repository.findByNotificationId(notificationId)
                .orElseThrow(() -> new IllegalStateException("Notification not found"));
        repository.delete(item);
    }

    private FailedEmailNotification resend(FailedEmailNotification item) {
        item.setLastTriedAt(TimeUtil.now());
        item.setRetryCount(Math.max(0, item.getRetryCount()) + 1);
        item.setUpdatedAt(TimeUtil.now());

        try {
            SimpleMailMessage mail = new SimpleMailMessage();
            if (senderEmail != null && !senderEmail.isBlank()) {
                mail.setFrom(senderEmail.trim());
            }
            if (item.getReplyToEmail() != null && !item.getReplyToEmail().isBlank() && !"-".equals(item.getReplyToEmail())) {
                mail.setReplyTo(item.getReplyToEmail().trim());
            }
            mail.setTo(item.getToEmail());
            mail.setSubject(item.getSubject());
            mail.setText(item.getBody());
            mailSender.send(mail);

            item.setStatus(EmailNotificationStatus.SENT);
            item.setSentAt(TimeUtil.now());
            item.setLastError(null);
            recordSentNotification(item);
        } catch (Exception ex) {
            item.setStatus(EmailNotificationStatus.FAILED);
            item.setLastError(safe(ex.getMessage()));
        }
        return repository.save(item);
    }

    private void recordSentNotification(FailedEmailNotification item) {
        if (item == null || item.getNotificationId() == null || item.getNotificationId().isBlank()) {
            return;
        }
        String messageId = "OUT-" + item.getNotificationId();
        ContactMessage existing = contactMessageRepository.findByMessageId(messageId);
        if (existing != null) {
            return;
        }

        ContactMessage message = new ContactMessage();
        message.setMessageId(messageId);
        message.setSource("SYSTEM");
        message.setName(item.getToEmail());
        message.setEmail(item.getToEmail());
        message.setSubject(item.getSubject());
        message.setMessage(item.getBody());
        message.setReplied(true);
        message.setReplySubject(item.getSubject());
        message.setReplyMessage(item.getBody());
        message.setRepliedBy("System");
        message.setRepliedAt(item.getSentAt() != null ? item.getSentAt() : TimeUtil.now());
        message.setCreatedAt(item.getSentAt() != null ? item.getSentAt() : TimeUtil.now());
        contactMessageRepository.save(message);
    }

    private String buildDedupeKey(String channel,
                                  String toEmail,
                                  String subject,
                                  String shipmentId,
                                  String driverId,
                                  String customerId) {
        return String.join("|",
                normalizeKey(channel),
                normalizeKey(toEmail),
                normalizeKey(subject),
                normalizeKey(shipmentId),
                normalizeKey(driverId),
                normalizeKey(customerId)
        );
    }

    private String normalizeKey(String value) {
        if (value == null) {
            return "-";
        }
        String trimmed = value.trim();
        if (trimmed.isEmpty()) {
            return "-";
        }
        return trimmed.toLowerCase();
    }

    private String safe(String value) {
        if (value == null || value.isBlank()) {
            return "-";
        }
        return value.trim();
    }
}


