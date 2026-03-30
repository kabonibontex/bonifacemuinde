package com.portlink.backend.service.email;

public interface EmailSender {
    void send(String toEmail, String subject, String body, String replyToEmail);
}
