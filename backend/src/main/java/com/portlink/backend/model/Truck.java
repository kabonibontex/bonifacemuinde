package com.portlink.backend.model;

import lombok.Data;
import org.springframework.data.annotation.Id;
import org.springframework.data.mongodb.core.mapping.Document;

@Data
@Document(collection = "trucks")
public class Truck {
    @Id
    private String id;
    
    private String truckId;
    private String plateNumber;
    private String capacity;
    private String ownerCompany;
    private TruckStatus status;
    private String currentDriverId;
    private String currentShipmentId;
}
