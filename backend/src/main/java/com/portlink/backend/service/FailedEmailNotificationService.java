package com.portlink.backend.service;

import com.portlink.backend.model.EmailNotificationStatus;
import com.portlink.backend.model.FailedEmailNotification;
import com.portlink.backend.repository.FailedEmailNotificationRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.stereotype.Service;

import java.time.LocalDateTime;
import java.util.List;

@Service
@RequiredArgsConstructor
public class FailedEmailNotificationService {

    private final FailedEmailNotificationRepository repository;
    private final JavaMailSender mailSender;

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
        FailedEmailNotification item = FailedEmailNotification.create(
                safe(channel),
                safe(toEmail),
                safe(subject),
                safe(body),
                safe(replyToEmail),
                safe(shipmentId),
                safe(driverId),
                safe(customerId),
                safe(errorMessage)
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

    private FailedEmailNotification resend(FailedEmailNotification item) {
        item.setLastTriedAt(LocalDateTime.now());
        item.setRetryCount(Math.max(0, item.getRetryCount()) + 1);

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
            item.setSentAt(LocalDateTime.now());
            item.setLastError(null);
        } catch (Exception ex) {
            item.setStatus(EmailNotificationStatus.FAILED);
            item.setLastError(safe(ex.getMessage()));
        }
        return repository.save(item);
    }

    private String safe(String value) {
        if (value == null || value.isBlank()) {
            return "-";
        }
        return value.trim();
    }
}

