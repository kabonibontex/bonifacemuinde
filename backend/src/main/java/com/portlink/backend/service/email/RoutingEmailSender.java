package com.portlink.backend.service.email;

import lombok.RequiredArgsConstructor;
import org.springframework.context.annotation.Primary;
import org.springframework.stereotype.Component;

@Component
@Primary
@RequiredArgsConstructor
public class RoutingEmailSender implements EmailSender {

    private final ResendEmailSender resendEmailSender;
    private final SmtpEmailSender smtpEmailSender;

    @Override
    public void send(String toEmail, String subject, String body, String replyToEmail) {
        if (resendEmailSender.isEnabled()) {
            resendEmailSender.send(toEmail, subject, body, replyToEmail);
            return;
        }
        smtpEmailSender.send(toEmail, subject, body, replyToEmail);
    }
}
