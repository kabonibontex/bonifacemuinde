package com.portlink.backend.service.email;

import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.stereotype.Component;

@Component
@RequiredArgsConstructor
public class SmtpEmailSender implements EmailSender {

    private final JavaMailSender mailSender;

    @Value("${spring.mail.username:}")
    private String senderEmail;

    @Override
    public void send(String toEmail, String subject, String body, String replyToEmail) {
        if (toEmail == null || toEmail.isBlank()) {
            return;
        }
        SimpleMailMessage mail = new SimpleMailMessage();
        if (senderEmail != null && !senderEmail.isBlank()) {
            mail.setFrom(senderEmail.trim());
        }
        if (replyToEmail != null && !replyToEmail.isBlank() && !"-".equals(replyToEmail)) {
            mail.setReplyTo(replyToEmail.trim());
        }
        mail.setTo(toEmail.trim());
        mail.setSubject(subject == null ? "" : subject);
        mail.setText(body == null ? "" : body);
        mailSender.send(mail);
    }
}
