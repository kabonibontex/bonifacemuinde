package com.portlink.backend.service;

import com.portlink.backend.model.Driver;
import com.portlink.backend.model.Shipment;
import com.portlink.backend.model.Truck;
import com.portlink.backend.model.User;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.stereotype.Service;

@Service
@RequiredArgsConstructor
public class AssignmentEmailService {

    private final JavaMailSender mailSender;
    private final FailedEmailNotificationService failedEmailNotificationService;

    @Value("${spring.mail.username:}")
    private String senderEmail;

    public void sendDriverAssignmentEmail(Driver driver, Shipment shipment, Truck truck, User customer) {
        if (driver == null || shipment == null || truck == null) {
            return;
        }
        if (driver.getEmail() == null || driver.getEmail().isBlank()) {
            return;
        }

        String subject = "New Shipment Assignment - " + safe(shipment.getShipmentId());
        String body =
                "Hello " + safe(driver.getName()) + ",\n\n"
                        + "You have been assigned a new shipment. Details:\n\n"
                        + "Shipment ID: " + safe(shipment.getShipmentId()) + "\n"
                        + "Customer Name: " + safe(customer != null ? customer.getFullName() : null) + "\n"
                        + "Customer Phone: " + safe(customer != null ? customer.getPhoneNumber() : null) + "\n"
                        + "Container No: " + safe(shipment.getContainerNumber()) + "\n"
                        + "Truck Plate No: " + safe(truck.getPlateNumber()) + "\n"
                        + "Origin: " + safe(shipment.getOriginPort()) + "\n"
                        + "Destination: " + safe(shipment.getDestinationPort()) + "\n\n"
                        + "Please proceed accordingly.\n\n"
                        + "PortLink System";

        try {
            SimpleMailMessage mail = new SimpleMailMessage();
            if (senderEmail != null && !senderEmail.isBlank()) {
                mail.setFrom(senderEmail);
            }
            mail.setTo(driver.getEmail().trim());
            mail.setSubject(subject);
            mail.setText(body);
            mailSender.send(mail);
        } catch (Exception ex) {
            failedEmailNotificationService.queueFailedNotification(
                    "ASSIGNMENT_DRIVER",
                    safe(driver.getEmail()),
                    subject,
                    body,
                    "",
                    safe(shipment.getShipmentId()),
                    safe(driver.getDriverId()),
                    safe(customer != null ? customer.getUserId() : null),
                    safe(ex.getMessage())
            );
        }
    }

    public void sendCustomerAssignmentEmail(User customer, Shipment shipment, Truck truck, Driver driver) {
        if (customer == null || shipment == null || truck == null || driver == null) {
            return;
        }
        if (customer.getEmail() == null || customer.getEmail().isBlank()) {
            return;
        }

        String subject = "Shipment Assigned - " + safe(shipment.getShipmentId());
        String body =
                "Hello " + safe(customer.getFullName()) + ",\n\n"
                        + "Your shipment has been assigned. Details:\n\n"
                        + "Shipment ID: " + safe(shipment.getShipmentId()) + "\n"
                        + "Truck Plate No: " + safe(truck.getPlateNumber()) + "\n"
                        + "Driver Name: " + safe(driver.getName()) + "\n"
                        + "Driver Phone: " + safe(driver.getPhoneNumber()) + "\n"
                        + "Origin: " + safe(shipment.getOriginPort()) + "\n"
                        + "Destination: " + safe(shipment.getDestinationPort()) + "\n\n"
                        + "PortLink System";

        try {
            SimpleMailMessage mail = new SimpleMailMessage();
            if (senderEmail != null && !senderEmail.isBlank()) {
                mail.setFrom(senderEmail);
            }
            mail.setTo(customer.getEmail().trim());
            mail.setSubject(subject);
            mail.setText(body);
            mailSender.send(mail);
        } catch (Exception ex) {
            failedEmailNotificationService.queueFailedNotification(
                    "ASSIGNMENT_CUSTOMER",
                    safe(customer.getEmail()),
                    subject,
                    body,
                    "",
                    safe(shipment.getShipmentId()),
                    safe(driver.getDriverId()),
                    safe(customer.getUserId()),
                    safe(ex.getMessage())
            );
        }
    }

    private String safe(String value) {
        if (value == null || value.isBlank()) {
            return "-";
        }
        return value.trim();
    }
}
