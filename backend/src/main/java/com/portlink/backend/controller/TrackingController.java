package com.portlink.backend.controller;

import com.portlink.backend.util.TimeUtil;
import com.portlink.backend.model.Location;
import com.portlink.backend.model.Shipment;
import com.portlink.backend.repository.LocationRepository;
import com.portlink.backend.repository.ShipmentRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.web.bind.annotation.*;
import java.time.LocalDateTime;

@RestController
@RequestMapping("/api/tracking")
@CrossOrigin(origins = "*")
@RequiredArgsConstructor
public class TrackingController {

    private static final Logger log = LoggerFactory.getLogger(TrackingController.class);
    
    private final LocationRepository locationRepository;
    private final ShipmentRepository shipmentRepository;
    private final SimpMessagingTemplate messagingTemplate;
    
    @PostMapping("/shipments/{shipmentId}/location")
    public ResponseEntity<?> updateLocation(@PathVariable String shipmentId,
                                           @RequestBody Location location) {
        location.setShipmentId(shipmentId);
        location.setTimestamp(TimeUtil.now());
        locationRepository.save(location);
        
        Shipment shipment = shipmentRepository.findByShipmentId(shipmentId);
        shipment.setCurrentLocation(location);
        shipmentRepository.save(shipment);
        
        // Best-effort WebSocket push; do not fail HTTP update if socket delivery is unavailable.
        try {
            messagingTemplate.convertAndSend("/topic/shipment/" + shipmentId, location);
        } catch (Exception ex) {
            log.warn("WebSocket push failed for shipment {}: {}", shipmentId, ex.getMessage());
        }
        
        return ResponseEntity.ok(location);
    }
    
    @GetMapping("/shipments/{shipmentId}/location")
    public ResponseEntity<?> getLastLocation(@PathVariable String shipmentId) {
        Location location = locationRepository.findFirstByShipmentIdOrderByTimestampDesc(shipmentId);
        return ResponseEntity.ok(location);
    }
}




