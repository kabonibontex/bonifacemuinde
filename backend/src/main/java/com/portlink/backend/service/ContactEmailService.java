package com.portlink.backend.service;

import com.portlink.backend.model.ContactMessage;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.stereotype.Service;

@Service
@RequiredArgsConstructor
public class ContactEmailService {

    private final JavaMailSender mailSender;
    private final FailedEmailNotificationService failedEmailNotificationService;

    @Value("${contact.receiver.email:portlink.bonny@gmail.com}")
    private String receiverEmail;

    @Value("${spring.mail.username:}")
    private String senderEmail;

    public boolean sendNewContactNotification(ContactMessage contactMessage) {
        String subject = "New Contact Message - " + safe(contactMessage != null ? contactMessage.getMessageId() : "");
        String body =
                "You received a new contact message.\n\n"
                        + "Message ID: " + safe(contactMessage != null ? contactMessage.getMessageId() : "") + "\n"
                        + "Name: " + safe(contactMessage != null ? contactMessage.getName() : "") + "\n"
                        + "Email: " + safe(contactMessage != null ? contactMessage.getEmail() : "") + "\n\n"
                        + "Message:\n"
                        + safe(contactMessage != null ? contactMessage.getMessage() : "");

        if (contactMessage == null) {
            failedEmailNotificationService.queueFailedNotification(
                    "CONTACT_FORM_NOTIFICATION",
                    receiverEmail,
                    subject,
                    body,
                    "",
                    "",
                    "",
                    "",
                    "Contact message is missing"
            );
            return false;
        }

        SimpleMailMessage message = new SimpleMailMessage();
        try {
            if (senderEmail != null && !senderEmail.isBlank()) {
                message.setFrom(senderEmail);
            }
            if (contactMessage.getEmail() != null && !contactMessage.getEmail().isBlank()) {
                message.setReplyTo(contactMessage.getEmail().trim());
            }
            message.setTo(receiverEmail);
            message.setSubject(subject);
            message.setText(body);
            mailSender.send(message);
            return true;
        } catch (Exception ex) {
            failedEmailNotificationService.queueFailedNotification(
                    "CONTACT_FORM_NOTIFICATION",
                    receiverEmail,
                    subject,
                    body,
                    safe(contactMessage.getEmail()),
                    "",
                    "",
                    "",
                    safe(ex.getMessage())
            );
            return false;
        }
    }

    public boolean sendContactReply(ContactMessage contactMessage, String subject, String replyBody, String adminName) {
        String resolvedSubject = safe(subject);
        String resolvedBody =
                "Hello " + safe(contactMessage != null ? contactMessage.getName() : "") + ",\n\n"
                        + safe(replyBody) + "\n\n"
                        + "Original message:\n"
                        + safe(contactMessage != null ? contactMessage.getMessage() : "") + "\n\n"
                        + "Regards,\n"
                        + safe(adminName);

        if (contactMessage == null) {
            failedEmailNotificationService.queueFailedNotification(
                    "CONTACT_REPLY",
                    "",
                    resolvedSubject,
                    resolvedBody,
                    "",
                    "",
                    "",
                    "",
                    "Contact message is missing"
            );
            return false;
        }

        SimpleMailMessage message = new SimpleMailMessage();
        try {
            if (senderEmail != null && !senderEmail.isBlank()) {
                message.setFrom(senderEmail);
            }
            message.setTo(contactMessage.getEmail());
            message.setSubject(resolvedSubject);
            message.setText(resolvedBody);
            mailSender.send(message);
            return true;
        } catch (Exception ex) {
            failedEmailNotificationService.queueFailedNotification(
                    "CONTACT_REPLY",
                    safe(contactMessage.getEmail()),
                    resolvedSubject,
                    resolvedBody,
                    "",
                    "",
                    "",
                    "",
                    safe(ex.getMessage())
            );
            return false;
        }
    }

    private String safe(String value) {
        return value == null ? "" : value;
    }
}
