package com.portlink.backend.controller;
import com.portlink.backend.util.TimeUtil;
import com.portlink.backend.dto.ApiResponse;
import com.portlink.backend.dto.ContactMessageRequest;
import com.portlink.backend.dto.StatisticsResponse;
import com.portlink.backend.model.ContactMessage;
import com.portlink.backend.model.Payment;
import com.portlink.backend.model.PaymentStatus;
import com.portlink.backend.model.Shipment;
import com.portlink.backend.model.ShipmentStatus;
import com.portlink.backend.repository.ContactMessageRepository;
import com.portlink.backend.repository.DriverRepository;
import com.portlink.backend.repository.PaymentRepository;
import com.portlink.backend.repository.ShipmentRepository;
import com.portlink.backend.repository.TruckRepository;
import com.portlink.backend.service.ContactEmailService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Collectors;



@RestController
@RequestMapping("/api/public")
@CrossOrigin(origins = "*")
@RequiredArgsConstructor
public class PublicController {

    private final ShipmentRepository shipmentRepository;
    private final DriverRepository driverRepository;
    private final TruckRepository truckRepository;
    private final PaymentRepository paymentRepository;
    private final ContactMessageRepository contactMessageRepository;
    private final ContactEmailService contactEmailService;

    @GetMapping("/statistics")
    public ResponseEntity<?> getStatistics() {
        List<Shipment> allShipments = shipmentRepository.findAll();
        List<Payment> completedPayments = paymentRepository.findByStatus(PaymentStatus.COMPLETED);
        
        long totalShipments = allShipments.size();
        long activeDrivers = driverRepository.findAll().stream()
                .filter(d -> d.getStatus() == com.portlink.backend.model.DriverStatus.ON_TRIP)
                .count();
        long activeTrucks = truckRepository.findAll().stream()
                .filter(t -> t.getStatus() == com.portlink.backend.model.TruckStatus.ASSIGNED)
                .count();
        
        long deliveredWithEta = allShipments.stream()
                .filter(s -> s.getStatus() == ShipmentStatus.DELIVERED && 
                        s.getActualArrival() != null && 
                        s.getEstimatedArrival() != null)
                .count();

        long deliveredOnTime = allShipments.stream()
                .filter(s -> s.getStatus() == ShipmentStatus.DELIVERED &&
                        s.getActualArrival() != null &&
                        s.getEstimatedArrival() != null &&
                        !s.getActualArrival().isAfter(s.getEstimatedArrival()))
                .count();
        
        double onTimeRate = deliveredWithEta > 0 ?
                (double) deliveredOnTime / deliveredWithEta * 100 : 0;
        
        double totalRevenue = completedPayments.stream()
                .mapToDouble(Payment::getAmount)
                .sum();
        
        Map<String, Long> shipmentsByStatus = allShipments.stream()
                .collect(Collectors.groupingBy(
                    s -> s.getStatus().toString(),
                    Collectors.counting()
                ));
        
        StatisticsResponse stats = StatisticsResponse.builder()
                .totalShipments(totalShipments)
                .activeDrivers(activeDrivers)
                .activeTrucks(activeTrucks)
                .onTimeDelivery(Math.round(onTimeRate * 100.0) / 100.0)
                .pendingShipments(shipmentsByStatus.getOrDefault("PENDING", 0L))
                .inTransitShipments(shipmentsByStatus.getOrDefault("IN_TRANSIT", 0L))
                .deliveredShipments(shipmentsByStatus.getOrDefault("DELIVERED", 0L))
                .totalRevenue(totalRevenue)
                .shipmentsByStatus(shipmentsByStatus)
                .revenueByMonth(new HashMap<>())
                .build();
        
        return ResponseEntity.ok(ApiResponse.success("Statistics retrieved", stats));
    }

    @GetMapping("/health")
    public ResponseEntity<?> healthCheck() {
        Map<String, String> status = new HashMap<>();
        status.put("status", "UP");
        status.put("service", "PortLink System");
        status.put("timestamp", TimeUtil.now().toString());
        return ResponseEntity.ok(status);
    }

    @PostMapping("/contact")
    public ResponseEntity<?> submitContactMessage(@Valid @RequestBody ContactMessageRequest request) {
        try {
            ContactMessage contactMessage = new ContactMessage();
            contactMessage.setMessageId("MSG-" + UUID.randomUUID().toString().substring(0, 8).toUpperCase());
            contactMessage.setExternalMessageId("");
            contactMessage.setSource("FORM");
            contactMessage.setName(request.getName().trim());
            contactMessage.setEmail(request.getEmail().trim());
            contactMessage.setSubject("Website Contact Form");
            contactMessage.setMessage(request.getMessage().trim());
            contactMessage.setReplied(false);
            contactMessage.setCreatedAt(TimeUtil.now());

            contactMessageRepository.save(contactMessage);
            boolean sent = contactEmailService.sendNewContactNotification(contactMessage);

            if (sent) {
                return ResponseEntity.ok(ApiResponse.success("Message submitted successfully", contactMessage));
            }
            return ResponseEntity.ok(ApiResponse.success(
                    "Message submitted successfully. Email notification was queued for resend.",
                    contactMessage
            ));
        } catch (Exception ex) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                    .body(ApiResponse.error("Failed to submit message: " + ex.getMessage()));
        }
    }
}

